"""KnowledgeService：私有知识库（ToB 技术设计第 2、3、10 节）。

- 知识库挂在作者账号下。样例知识库（is_sample）所有登录用户都能查看和引用，修改和删除仍只允许所有者；
- 上传 TXT → 规范化存全文 → 入队 run_kb_index（bulk 队列）：解析 → 分层分块 → 向量化（缓存）→ 知识点总结；
  同一文件（内容指纹相同）不重复处理；作者改过的分类和知识点不会被覆盖；
- 故事 ⟷ 知识库多对多（story_kbs）：制作故事时作者自己选引入哪些知识库、哪些知识点，不自动引入。
"""
from __future__ import annotations

import base64
import binascii
import logging
import uuid

import asyncpg
from inplay_engine.contracts import KChunk, KPoint, StoryKnowledge
from inplay_engine.llm import LLMRouter, StructuredCaller
from inplay_engine.llm.embed import Embedder, text_hash
from inplay_engine.systems.knowledge.chunking import chunk_document, decode, embed_text, normalize_text, sha256
from inplay_engine.systems.knowledge.points import SectionIn, extract_points
from inplay_engine.tools.prompts import PromptLibrary

from ..core.errors import AppError, not_found

log = logging.getLogger("inplay.knowledge")

MAX_BYTES = 5 * 1024 * 1024
KB_QUEUE = "arq:bulk"


def vec(v: list[float]) -> str:
    return "[" + ",".join(f"{x:.6f}" for x in v) + "]"


def _iso(v):
    return v.isoformat() if v else None


# —— 知识库 ——
KB_JSON = """json_build_object('id', k.id, 'name', k.name, 'domain', k.domain, 'status', k.status, 'progress', k.progress,
  'error', k.error, 'updated_at', k.updated_at, 'sample', k.is_sample,
  'documents', (select count(*) from kb_documents d where d.kb_id = k.id),
  'points', (select count(*) from kb_points p where p.kb_id = k.id),
  'used_by', (select count(*) from story_kbs sk join stories s on s.id = sk.story_id
              where sk.kb_id = k.id and s.deleted_at is null))"""


async def owned_kb(pool, kb_id: str, owner_id: str):
    try:
        row = await pool.fetchrow("select * from knowledge_bases where id = $1::uuid and owner_id = $2", kb_id, owner_id)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found("找不到这个知识库")
    return row


async def visible_kb(pool, kb_id: str, owner_id: str):
    """查看：自己的知识库，或标记为样例的知识库。"""
    try:
        row = await pool.fetchrow(
            "select * from knowledge_bases where id = $1::uuid and (owner_id = $2 or is_sample)", kb_id, owner_id)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found("找不到这个知识库")
    return row


async def list_mine(pool, owner_id: str) -> list[dict]:
    rows = await pool.fetch(
        f"""select {KB_JSON} as kb, (k.owner_id = $1) as mine from knowledge_bases k
            where k.owner_id = $1 or k.is_sample order by k.is_sample desc, k.created_at desc""", owner_id)
    out = []
    for r in rows:
        kb = r["kb"]
        kb["mine"] = r["mine"]
        out.append(kb)
    return out


async def get(pool, kb_id: str) -> dict:
    return await pool.fetchval(f"select {KB_JSON} from knowledge_bases k where k.id = $1", kb_id)


async def create(pool, owner_id: str, name: str, domain: str) -> dict:
    kid = await pool.fetchval("insert into knowledge_bases (owner_id, name, domain) values ($1, $2, $3) returning id",
                              owner_id, name.strip(), domain.strip())
    return await get(pool, kid)


async def update(pool, kb, name: str | None, domain: str | None) -> dict:
    await pool.execute("""update knowledge_bases set name = coalesce($2, name), domain = coalesce($3, domain),
                          updated_at = now() where id = $1""", kb["id"], name.strip() if name else None,
                       domain.strip() if domain is not None else None)
    return await get(pool, kb["id"])


async def used_by(pool, kb_id, viewer_id: str | None = None) -> list[dict]:
    if viewer_id:
        rows = await pool.fetch("""select s.id, coalesce(s.title, left(s.idea, 16)) as title, s.stage
                                   from story_kbs sk join stories s on s.id = sk.story_id
                                   where sk.kb_id = $1 and s.deleted_at is null and s.owner_id = $2
                                   order by s.updated_at desc""", kb_id, viewer_id)
    else:
        rows = await pool.fetch("""select s.id, coalesce(s.title, left(s.idea, 16)) as title, s.stage
                                   from story_kbs sk join stories s on s.id = sk.story_id
                                   where sk.kb_id = $1 and s.deleted_at is null order by s.updated_at desc""", kb_id)
    return [{"story_id": str(r["id"]), "title": r["title"], "stage": r["stage"]} for r in rows]


async def delete(pool, kb, force: bool = False) -> None:
    """被草稿故事引用时先提示（409 + 故事列表）；作者确认（force）后先解除关联再删。已发布的故事用的是快照，不受影响。"""
    if kb["is_sample"]:
        raise AppError("validation_error", "样例知识库不能删除")
    users = await used_by(pool, kb["id"])
    if users and not force:
        raise AppError("kb_in_use", f"有 {len(users)} 个故事引用了这个知识库", {"stories": users})
    async with pool.acquire() as conn:
        async with conn.transaction():
            await conn.execute("delete from story_kbs where kb_id = $1", kb["id"])
            await conn.execute("delete from knowledge_bases where id = $1", kb["id"])


# —— 文件 ——
async def add_document(pool, arq, kb, filename: str, data_b64: str) -> dict:
    try:
        raw = base64.b64decode(data_b64, validate=True)
    except (binascii.Error, ValueError):
        raise AppError("validation_error", "文件内容无法读取")
    if len(raw) > MAX_BYTES:
        raise AppError("validation_error", "文件不能超过 5 MB")
    if not filename.lower().endswith(".txt"):
        raise AppError("validation_error", "目前只支持 TXT 文件")
    content = normalize_text(decode(raw))
    if len(content.strip()) < 20:
        raise AppError("validation_error", "文件内容太少")
    h = sha256(content)
    row = await pool.fetchrow("""
      insert into kb_documents (kb_id, title, content, content_hash, lines) values ($1, $2, $3, $4, $5)
      on conflict (kb_id, content_hash) do nothing returning id""", kb["id"], filename[:120], content, h,
                              content.count("\n"))
    if row is None:  # 同一份内容已经上传过：不重复处理
        did = await pool.fetchval("select id from kb_documents where kb_id = $1 and content_hash = $2", kb["id"], h)
        return {"document": await document(pool, did), "duplicate": True, "kb": await enqueue_index(pool, arq, kb["id"])}
    return {"document": await document(pool, row["id"]), "duplicate": False, "kb": await enqueue_index(pool, arq, kb["id"])}


async def document(pool, did) -> dict:
    r = await pool.fetchrow("""select d.id, d.title, d.lines, d.status, d.error, d.created_at, length(d.content) as chars,
                                 (select count(*) from kb_sections s where s.doc_id = d.id) as sections
                               from kb_documents d where d.id = $1""", did)
    return {"id": str(r["id"]), "title": r["title"], "lines": r["lines"], "chars": r["chars"], "status": r["status"],
            "error": r["error"], "sections": r["sections"], "created_at": _iso(r["created_at"])}


async def documents(pool, kb_id) -> list[dict]:
    ids = await pool.fetch("select id from kb_documents where kb_id = $1 order by created_at", kb_id)
    return [await document(pool, r["id"]) for r in ids]


async def delete_document(pool, arq, did: str, owner_id: str) -> dict:
    try:
        row = await pool.fetchrow("""select d.id, d.kb_id from kb_documents d join knowledge_bases k on k.id = d.kb_id
                                     where d.id = $1::uuid and k.owner_id = $2""", did, owner_id)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found("找不到这个文件")
    await pool.execute("delete from kb_documents where id = $1", row["id"])
    return {"kb": await enqueue_index(pool, arq, row["kb_id"])}


async def enqueue_index(pool, arq, kb_id) -> dict:
    await pool.execute("""update knowledge_bases set status = 'indexing', error = null, updated_at = now(),
                          progress = '{"step": "parse", "label": "排队处理", "done": 0, "total": 0}' where id = $1""", kb_id)
    try:
        await arq.enqueue_job("run_kb_index", str(kb_id), _job_id=f"kb:{kb_id}:{uuid.uuid4().hex[:8]}", _queue_name=KB_QUEUE)
    except Exception as e:  # noqa: BLE001
        log.warning("enqueue kb_index failed: %s", e)
        await pool.execute("update knowledge_bases set status = 'failed', error = '任务队列不可用，请稍后重试' where id = $1",
                           kb_id)
    return await get(pool, kb_id)


# —— 清单（分类 + 知识点）——
async def outline(pool, kb, viewer_id: str | None = None) -> dict:
    cats = await pool.fetch("select id, name, description, sort, edited_by_author from kb_categories where kb_id = $1 "
                            "order by sort, name", kb["id"])
    pts = await pool.fetch("""
      select p.id, p.category_id, p.title, p.summary, p.kind, p.must_rule, p.edited_by_author, p.stale, p.chunk_ids,
        coalesce((select json_agg(json_build_object('chunk_id', c.id, 'doc', d.title, 'path', s.heading_path,
                                                    'lines', json_build_array(c.line_start, c.line_end)) order by c.char_start)
                  from kb_chunks c join kb_sections s on s.id = c.section_id join kb_documents d on d.id = s.doc_id
                  where c.id = any(p.chunk_ids)), '[]') as sources
      from kb_points p where p.kb_id = $1 order by p.created_at, p.id""", kb["id"])
    out = []
    for c in list(cats) + [None]:
        cid = c["id"] if c else None
        items = [{"id": str(p["id"]), "title": p["title"], "summary": p["summary"], "kind": p["kind"],
                  "must_rule": p["must_rule"], "edited_by_author": p["edited_by_author"], "stale": p["stale"],
                  "sources": p["sources"]} for p in pts if p["category_id"] == cid]
        if c is None and not items:
            continue
        out.append({"id": str(cid) if cid else None, "name": c["name"] if c else "未分类",
                    "description": c["description"] if c else "", "points": items})
    data = {"kb": await get(pool, kb["id"]), "documents": await documents(pool, kb["id"]), "categories": out,
            "used_by": await used_by(pool, kb["id"], viewer_id)}
    if viewer_id is not None:
        data["kb"]["mine"] = str(kb["owner_id"]) == str(viewer_id)
    return data


async def update_category(pool, cid: str, owner_id: str, body) -> dict:
    try:
        row = await pool.fetchrow("""
          update kb_categories c set name = coalesce($3, c.name), description = coalesce($4, c.description),
            sort = coalesce($5, c.sort), edited_by_author = true
          from knowledge_bases k where k.id = c.kb_id and c.id = $1::uuid and k.owner_id = $2
          returning c.id, c.name, c.description, c.sort""", cid, owner_id, body.name, body.description, body.sort)
    except asyncpg.UniqueViolationError:
        raise AppError("validation_error", "已经有同名的分类")
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found("找不到这个分类")
    return {"id": str(row["id"]), "name": row["name"], "description": row["description"], "sort": row["sort"]}


async def update_point(pool, pid: str, owner_id: str, body) -> dict:
    try:
        p = await pool.fetchrow("""select p.* from kb_points p join knowledge_bases k on k.id = p.kb_id
                                   where p.id = $1::uuid and k.owner_id = $2""", pid, owner_id)
    except (asyncpg.DataError, ValueError):
        p = None
    if p is None:
        raise not_found("找不到这个知识点")
    if body.merge_into:  # 合并：来源并到目标知识点，本条删除，引用它的故事改指向目标
        try:
            t = await pool.fetchrow("select * from kb_points where id = $1::uuid and kb_id = $2", body.merge_into, p["kb_id"])
        except (asyncpg.DataError, ValueError):
            t = None
        if t is None or t["id"] == p["id"]:
            raise AppError("validation_error", "合并目标不在同一个知识库里")
        async with pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("""update kb_points set section_ids = array(select distinct unnest(section_ids || $2)),
                                      chunk_ids = array(select distinct unnest(chunk_ids || $3)), edited_by_author = true
                                      where id = $1""", t["id"], p["section_ids"], p["chunk_ids"])
                await conn.execute("""update story_kbs set point_ids = array(select distinct x from unnest(
                                        array_replace(point_ids, $1, $2)) x) where kb_id = $3""", p["id"], t["id"], p["kb_id"])
                await conn.execute("delete from kb_points where id = $1", p["id"])
        return {"id": str(t["id"]), "merged": True}
    if body.category_id is not None:
        ok = await pool.fetchval("select 1 from kb_categories where id = $1::uuid and kb_id = $2", body.category_id, p["kb_id"])
        if not ok:
            raise AppError("validation_error", "分类不在这个知识库里")
    row = await pool.fetchrow("""
      update kb_points set title = coalesce($2, title), summary = coalesce($3, summary), kind = coalesce($4, kind),
        must_rule = case when $5::boolean then nullif($6, '') else must_rule end,
        category_id = coalesce($7::uuid, category_id), edited_by_author = true
      where id = $1 returning id, title, summary, kind, must_rule, category_id""",
        p["id"], body.title, body.summary, body.kind, body.must_rule is not None, body.must_rule or "", body.category_id)
    return {"id": str(row["id"]), "title": row["title"], "summary": row["summary"], "kind": row["kind"],
            "must_rule": row["must_rule"], "category_id": str(row["category_id"]) if row["category_id"] else None}


async def chunk_view(pool, cid: str, owner_id: str) -> dict:
    """出处弹窗：被引用段落 + 所在小节全文（作者，或样例知识库的读者）。"""
    try:
        r = await pool.fetchrow("""
          select c.text, c.line_start, c.line_end, c.char_start, c.char_end, s.heading_path, d.title as doc,
                 substring(d.content from s.char_start + 1 for s.char_end - s.char_start) as section_text,
                 s.char_start as section_start
          from kb_chunks c join kb_sections s on s.id = c.section_id join kb_documents d on d.id = s.doc_id
          join knowledge_bases k on k.id = d.kb_id
          where c.id = $1::uuid and (k.owner_id = $2 or k.is_sample)""", cid, owner_id)
    except (asyncpg.DataError, ValueError):
        r = None
    if r is None:
        raise not_found("找不到这段原文")
    return {"doc": r["doc"], "path": r["heading_path"], "lines": [r["line_start"], r["line_end"]], "text": r["text"],
            "section_text": r["section_text"], "section_start": r["section_start"], "char_start": r["char_start"]}


# —— 故事 ⟷ 知识库 ——
async def story_knowledge(pool, story_id) -> dict:
    rows = await pool.fetch("""
      select k.id, k.name, k.domain, sk.point_ids,
        coalesce((select json_agg(json_build_object('id', p.id, 'title', p.title, 'category', c.name) order by c.sort, p.created_at, p.id)
                  from kb_points p left join kb_categories c on c.id = p.category_id
                  where p.id = any(sk.point_ids)), '[]') as points
      from story_kbs sk join knowledge_bases k on k.id = sk.kb_id where sk.story_id = $1 order by k.name""", story_id)
    return {"items": [{"kb_id": str(r["id"]), "name": r["name"], "domain": r["domain"],
                       "point_ids": [str(p) for p in r["point_ids"]], "points": r["points"]} for r in rows]}


async def set_story_knowledge(pool, story_id, owner_id: str, items: list, conn=None) -> None:
    """写 story_kbs：可以引用自己的知识库和样例知识库；point_ids 只保留属于该知识库的知识点；空列表 = 该库全部知识点。"""
    c = conn or pool
    await c.execute("delete from story_kbs where story_id = $1", story_id)
    for it in items:
        try:
            ok = await c.fetchval(
                "select 1 from knowledge_bases where id = $1::uuid and (owner_id = $2 or is_sample)", it.kb_id, owner_id)
        except (asyncpg.DataError, ValueError):
            ok = None
        if not ok:
            raise AppError("validation_error", "只能引入自己的知识库或样例知识库")
        pts = await c.fetch("select id from kb_points where kb_id = $1::uuid and (cardinality($2::uuid[]) = 0 or id = any($2::uuid[]))",
                            it.kb_id, [p for p in it.point_ids])
        await c.execute("insert into story_kbs (story_id, kb_id, point_ids) values ($1, $2::uuid, $3::uuid[])",
                        story_id, it.kb_id, [r["id"] for r in pts])


async def load_story_knowledge(pool, story_id) -> StoryKnowledge | None:
    """worker 启动生成任务时调用：选中的知识点 + 它们来源小节里的全部段落（带向量）。没有挂知识库返回 None。"""
    rows = await pool.fetch("""
      select k.name as kb, k.domain, p.id, p.title, p.summary, p.kind, p.must_rule, p.section_ids, p.chunk_ids,
             coalesce(c.name, '') as category
      from story_kbs sk join knowledge_bases k on k.id = sk.kb_id
      join kb_points p on p.kb_id = sk.kb_id and p.id = any(sk.point_ids)
      left join kb_categories c on c.id = p.category_id
      where sk.story_id = $1 order by k.name, c.sort, p.created_at, p.id""", story_id)
    if not rows:
        return None
    secs = list({s for r in rows for s in r["section_ids"]})
    extra = list({c for r in rows for c in r["chunk_ids"]})
    chunks = await pool.fetch("""
      select c.id, c.section_id, c.text, c.line_start, c.line_end, c.char_start, c.char_end, s.heading_path,
             d.title as doc, k.name as kb, c.embedding::real[] as embedding
      from kb_chunks c join kb_sections s on s.id = c.section_id join kb_documents d on d.id = s.doc_id
      join knowledge_bases k on k.id = d.kb_id where c.section_id = any($1::uuid[]) or c.id = any($2::uuid[])""",
                             secs, extra)
    kchunks = {str(c["id"]): KChunk(id=str(c["id"]), section_id=str(c["section_id"]), text=c["text"],
                                     heading_path=c["heading_path"], doc_title=c["doc"], kb_name=c["kb"],
                                     line_start=c["line_start"], line_end=c["line_end"], char_start=c["char_start"],
                                     char_end=c["char_end"], embedding=list(c["embedding"]) if c["embedding"] else None)
               for c in chunks}
    points = [KPoint(id=str(r["id"]), ref=f"p{i}", title=r["title"], summary=r["summary"], kind=r["kind"],
                     must_rule=r["must_rule"], category=r["category"], section_ids=[str(s) for s in r["section_ids"]],
                     chunk_ids=[str(c) for c in r["chunk_ids"] if str(c) in kchunks])
              for i, r in enumerate(rows, 1)]
    domain = "、".join(dict.fromkeys(r["domain"] or r["kb"] for r in rows))
    return StoryKnowledge(domain=domain, points=points, chunks=kchunks)


# —— 处理（worker：run_kb_index）——
async def _progress(pool, kb_id, step: str, label: str, done: int = 0, total: int = 0) -> None:
    await pool.execute("update knowledge_bases set progress = $2, updated_at = now() where id = $1", kb_id,
                       {"step": step, "label": label, "done": done, "total": total})


async def cached_embed(pool, emb: Embedder, texts: list[str]) -> list[list[float]]:
    """先查 embedding_cache，没有的才调用接口（相同文本不重复向量化）。"""
    hashes = [text_hash(emb.model, t) for t in texts]
    rows = await pool.fetch("select text_hash, embedding::real[] as e from embedding_cache where model = $1 and "
                            "text_hash = any($2::text[])", emb.model, list(set(hashes)))
    have = {r["text_hash"]: list(r["e"]) for r in rows}
    missing = [i for i, h in enumerate(hashes) if h not in have]
    todo = list(dict.fromkeys(hashes[i] for i in missing))
    if todo:
        first = {hashes[i]: texts[i] for i in missing}
        vecs = await emb.embed([first[h] for h in todo])
        await pool.executemany("insert into embedding_cache (text_hash, model, embedding) values ($1, $2, $3::vector) "
                               "on conflict do nothing", [(h, emb.model, vec(v)) for h, v in zip(todo, vecs)])
        have.update(zip(todo, vecs))
    return [have[h] for h in hashes]


async def run_index(pool, kb_id: str, llm_settings) -> None:
    kb = await pool.fetchrow("select * from knowledge_bases where id = $1", kb_id)
    if kb is None:
        return
    record = _recorder(pool)
    caller = StructuredCaller(LLMRouter(llm_settings), record=record, job_id=None, story_id=None)
    emb = Embedder(llm_settings, record=record)
    prompts = PromptLibrary()
    try:
        docs = await pool.fetch("select id, title, content from kb_documents where kb_id = $1 and status <> 'ready' "
                                "order by created_at", kb_id)
        for k, d in enumerate(docs):
            await _index_document(pool, kb_id, d, caller, emb, prompts, k, len(docs))
        await _cleanup_points(pool, kb_id)
        n = await pool.fetchval("select count(*) from kb_points where kb_id = $1", kb_id)
        has_docs = await pool.fetchval("select count(*) from kb_documents where kb_id = $1", kb_id)
        await pool.execute("""update knowledge_bases set status = $2, error = null, updated_at = now(),
                              progress = $3 where id = $1""", kb_id, "ready" if has_docs else "empty",
                           {"step": "done", "label": f"处理完成，共 {n} 个知识点", "done": 1, "total": 1})
    except Exception as e:
        log.exception("kb_index %s failed", kb_id)
        await pool.execute("update knowledge_bases set status = 'failed', error = $2, updated_at = now() where id = $1",
                           kb_id, f"处理没有成功：{type(e).__name__}: {str(e)[:200]}")


def _recorder(pool):
    async def record(call):
        try:
            await pool.execute("""insert into llm_calls (job_id, story_id, agent_node, kind, model, tokens_in, tokens_out,
                                  images, latency_ms, cost_cents, ok, error, tokens_cached)
                                  values (null, null, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)""",
                               call.agent_node, call.kind, call.model, call.tokens_in, call.tokens_out, call.images,
                               call.latency_ms, call.cost_cents, call.ok, call.error, call.tokens_cached)
        except Exception:  # noqa: BLE001
            log.exception("record kb call failed")
    return record


async def _index_document(pool, kb_id, d, caller, emb, prompts, k: int, n_docs: int) -> None:
    title = d["title"]
    await _progress(pool, kb_id, "parse", f"正在解析「{title}」", k, n_docs)
    secs = chunk_document(d["content"])
    await _progress(pool, kb_id, "chunk", f"「{title}」分成 {len(secs)} 个小节", k, n_docs)
    cats = sorted({s.category for s in secs if s.category}, key=[s.category for s in secs].index)
    async with pool.acquire() as conn:
        async with conn.transaction():
            await conn.execute("delete from kb_sections where doc_id = $1", d["id"])
            base = await conn.fetchval("select coalesce(max(sort), -1) + 1 from kb_categories where kb_id = $1", kb_id)
            for i, name in enumerate(cats):
                await conn.execute("insert into kb_categories (kb_id, name, sort) values ($1, $2, $3) on conflict do nothing",
                                   kb_id, name, base + i)
            cat_ids = {r["name"]: r["id"] for r in await conn.fetch("select id, name from kb_categories where kb_id = $1",
                                                                    kb_id)}
            sec_rows, chunk_rows, ins = [], [], []
            for s in secs:
                sid = str(uuid.uuid4())
                pairs = []
                sec_rows.append((sid, d["id"], cat_ids.get(s.category), s.heading_path, s.ord, s.line_start, s.line_end,
                                 s.char_start, s.char_end))
                for c in s.chunks:
                    cid = str(uuid.uuid4())
                    pairs.append((cid, c.text))
                    chunk_rows.append((cid, sid, c.ord, c.text, sha256(c.text), c.line_start, c.line_end, c.char_start,
                                       c.char_end, c.sentences, s.heading_path))
                ins.append(SectionIn(id=sid, category=s.category, heading_path=s.heading_path, chunks=pairs))
            await conn.executemany("""insert into kb_sections (id, doc_id, category_id, heading_path, ord, line_start,
                                      line_end, char_start, char_end) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)""", sec_rows)
            await conn.executemany("""insert into kb_chunks (id, section_id, ord, text, text_hash, line_start, line_end,
                                      char_start, char_end, sentences) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)""",
                                   [r[:10] for r in chunk_rows])
    await _progress(pool, kb_id, "embed", f"正在向量化「{title}」的 {len(chunk_rows)} 个段落", k, n_docs)
    vecs = await cached_embed(pool, emb, [embed_text(r[10], r[3]) for r in chunk_rows])
    await pool.executemany("update kb_chunks set embedding = $2::vector where id = $1",
                           [(r[0], vec(v)) for r, v in zip(chunk_rows, vecs)])
    await _progress(pool, kb_id, "points", f"正在总结「{title}」的知识点", k, n_docs)
    existing = [r["name"] for r in await pool.fetch("select name from kb_categories where kb_id = $1 order by sort", kb_id)]
    names, points = await extract_points(caller, prompts, ins, existing)
    async with pool.acquire() as conn:
        async with conn.transaction():
            base = await conn.fetchval("select coalesce(max(sort), -1) + 1 from kb_categories where kb_id = $1", kb_id)
            for i, name in enumerate(n for n in names if n not in existing):
                await conn.execute("insert into kb_categories (kb_id, name, sort) values ($1, $2, $3) on conflict do nothing",
                                   kb_id, name, base + i)
            cat_ids = {r["name"]: r["id"] for r in await conn.fetch("select id, name from kb_categories where kb_id = $1",
                                                                    kb_id)}
            pids = []
            for p in points:
                pid = await conn.fetchval("""insert into kb_points (kb_id, category_id, title, summary, kind, must_rule,
                                               section_ids, chunk_ids, created_at)
                                             values ($1, $2, $3, $4, $5, $6, $7::uuid[], $8::uuid[], clock_timestamp())
                                             returning id""", kb_id, cat_ids.get(p.category), p.title, p.summary, p.kind,
                                          p.must_rule, p.section_ids, p.chunk_ids)
                pids.append(pid)
            await conn.execute("update kb_documents set status = 'ready', error = null where id = $1", d["id"])
    if points:
        pv = await cached_embed(pool, emb, [f"{p.title}：{p.summary}" for p in points])
        await pool.executemany("update kb_points set embedding = $2::vector where id = $1",
                               [(pid, vec(v)) for pid, v in zip(pids, pv)])


async def _cleanup_points(pool, kb_id) -> None:
    """来源小节都已不存在的知识点：作者没改过的删掉，改过的标记"来源已失效"等作者处理；空分类（作者没改过的）删掉。"""
    await pool.execute("""
      with gone as (select p.id, p.edited_by_author from kb_points p where p.kb_id = $1
                    and not exists (select 1 from kb_sections s where s.id = any(p.section_ids))),
      d as (delete from kb_points p using gone g where p.id = g.id and not g.edited_by_author)
      update kb_points p set stale = true from gone g where p.id = g.id and g.edited_by_author""", kb_id)
    await pool.execute("""delete from kb_categories c where c.kb_id = $1 and not c.edited_by_author
                          and not exists (select 1 from kb_points p where p.category_id = c.id)
                          and not exists (select 1 from kb_sections s where s.category_id = c.id)""", kb_id)
