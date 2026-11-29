"""知识库与培训报告接口（ToB 技术设计第 10 节）。所有接口只允许所有者访问。"""
from __future__ import annotations

from fastapi import APIRouter, Request, Response

from inplay_engine.contracts import stage_at_least

from ..core.deps import UserDep, owned_story, story_of_edge, story_of_node
from ..core.errors import AppError
from ..core.identity import Player
from ..db.models import EDGE_JSON, NODE_JSON, edge_from, node_from
from ..schemas import (
    AssessmentPatch,
    InteractionPatch,
    KbCategoryPatch,
    KbDocumentIn,
    KbIn,
    KbPatch,
    KbPointPatch,
    KnowledgeIn,
)
from ..services import knowledge as kb_svc
from ..services import report as report_svc

router = APIRouter(prefix="/api")


def P(request: Request):
    return request.app.state.pool


def A(request: Request):
    return request.app.state.arq


# —— 知识库 ——
@router.get("/kb")
async def list_kb(request: Request, player: Player = UserDep):
    return await kb_svc.list_mine(P(request), player.id)


@router.post("/kb", status_code=201)
async def create_kb(body: KbIn, request: Request, player: Player = UserDep):
    return await kb_svc.create(P(request), player.id, body.name, body.domain)


@router.get("/kb/{kid}")
async def get_kb(kid: str, request: Request, player: Player = UserDep):
    kb = await kb_svc.visible_kb(P(request), kid, player.id)
    data = await kb_svc.get(P(request), kb["id"])
    data["mine"] = str(kb["owner_id"]) == str(player.id)
    return data


@router.patch("/kb/{kid}")
async def patch_kb(kid: str, body: KbPatch, request: Request, player: Player = UserDep):
    kb = await kb_svc.owned_kb(P(request), kid, player.id)
    return await kb_svc.update(P(request), kb, body.name, body.domain)


@router.delete("/kb/{kid}", status_code=204)
async def delete_kb(kid: str, request: Request, force: bool = False, player: Player = UserDep):
    kb = await kb_svc.owned_kb(P(request), kid, player.id)
    await kb_svc.delete(P(request), kb, force)
    return Response(status_code=204)


@router.post("/kb/{kid}/documents", status_code=201)
async def add_document(kid: str, body: KbDocumentIn, request: Request, player: Player = UserDep):
    kb = await kb_svc.owned_kb(P(request), kid, player.id)
    return await kb_svc.add_document(P(request), A(request), kb, body.filename, body.data)


@router.post("/kb/{kid}/reindex")
async def reindex(kid: str, request: Request, player: Player = UserDep):
    kb = await kb_svc.owned_kb(P(request), kid, player.id)
    if kb["status"] == "indexing":
        raise AppError("job_already_running", "知识库正在处理中")
    await P(request).execute("update kb_documents set status = 'pending' where kb_id = $1 and status = 'failed'", kb["id"])
    return await kb_svc.enqueue_index(P(request), A(request), kb["id"])


@router.delete("/kb/documents/{did}")
async def delete_document(did: str, request: Request, player: Player = UserDep):
    return await kb_svc.delete_document(P(request), A(request), did, player.id)


@router.get("/kb/{kid}/outline")
async def outline(kid: str, request: Request, player: Player = UserDep):
    kb = await kb_svc.visible_kb(P(request), kid, player.id)
    return await kb_svc.outline(P(request), kb, player.id)


@router.patch("/kb/categories/{cid}")
async def patch_category(cid: str, body: KbCategoryPatch, request: Request, player: Player = UserDep):
    return await kb_svc.update_category(P(request), cid, player.id, body)


@router.patch("/kb/points/{pid}")
async def patch_point(pid: str, body: KbPointPatch, request: Request, player: Player = UserDep):
    return await kb_svc.update_point(P(request), pid, player.id, body)


@router.get("/kb/chunks/{cid}")
async def chunk(cid: str, request: Request, player: Player = UserDep):
    return await kb_svc.chunk_view(P(request), cid, player.id)


# —— 故事 ⟷ 知识库 ——
@router.get("/stories/{sid}/knowledge")
async def get_story_knowledge(sid: str, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await kb_svc.story_knowledge(P(request), s["id"])


@router.get("/stories/{sid}/knowledge/preview")
async def preview_knowledge(sid: str, request: Request, player: Player = UserDep):
    """试玩草稿用：和发布快照同样的知识库部分（知识点编号、说明、被引用的原文段落），按草稿当前内容现算。"""
    from ..db.repos import graph as graph_repo
    from ..services.publish import knowledge_snapshot

    s = await owned_story(P(request), sid, player)
    graph = await graph_repo.load(P(request), str(s["id"]))
    knowledge, nodes, edges = await knowledge_snapshot(P(request), graph, str(s["id"]))
    return {"knowledge": knowledge, "nodes": nodes if knowledge else {}, "edges": edges if knowledge else {}}


@router.put("/stories/{sid}/knowledge")
async def put_story_knowledge(sid: str, body: KnowledgeIn, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    if stage_at_least(s["stage"], "storyline_confirmed"):
        raise AppError("validation_error", "故事线已经确认，不能再更换知识库")
    async with P(request).acquire() as conn:
        async with conn.transaction():
            await kb_svc.set_story_knowledge(P(request), s["id"], player.id, body.items, conn=conn)
    return await kb_svc.story_knowledge(P(request), s["id"])


# —— 工坊：判定、填写题（作者修改后锁定，重新生成时保留）——
@router.patch("/edges/{eid}/assessment")
async def patch_assessment(eid: str, body: AssessmentPatch, request: Request, player: Player = UserDep):
    s = await story_of_edge(P(request), eid, player)
    row = await P(request).fetchrow(f"""
      with u as (update edges e set assessment = coalesce(e.assessment, '{{}}'::jsonb)
                   || jsonb_build_object('verdict', $2::text, 'locked_by_author', $4::boolean)
                   || case when $3::text is null then '{{}}'::jsonb else jsonb_build_object('rationale', $3::text) end
                 where e.id = $1 returning e.*),
      b as (update stories set revision = revision + 1 where id = $5 returning revision)
      select {EDGE_JSON} as edge, (select revision from b) as revision from u e""",
                                    s["edge_id"], body.verdict, body.rationale, body.lock, s["id"])
    return {"edge": edge_from(row["edge"]).model_dump(mode="json"), "revision": row["revision"]}


@router.patch("/nodes/{nid}/interaction")
async def patch_interaction(nid: str, body: InteractionPatch, request: Request, player: Player = UserDep):
    s = await story_of_node(P(request), nid, player)
    it = body.interaction
    if it is not None:
        rule = it.get("answer_rule") or {}
        groups = [[str(w).strip()[:20] for w in g if str(w).strip()] for g in (rule.get("must_include") or [])][:6]
        it = {"kind": "input", "prompt": str(it.get("prompt") or "")[:200],
              "answer_rule": {"match": "exact" if rule.get("match") == "exact" else "keywords",
                              "must_include": [g for g in groups if g],
                              "must_not": [str(w).strip()[:20] for w in (rule.get("must_not") or []) if str(w).strip()][:8],
                              "exact": (str(rule.get("exact")).strip()[:40] or None) if rule.get("exact") else None},
              "locked_by_author": body.lock}
    row = await P(request).fetchrow(f"""
      with u as (update nodes n set interaction = $2::jsonb where n.id = $1 returning n.*),
      b as (update stories set revision = revision + 1 where id = $3 returning revision)
      select {NODE_JSON} as node, (select revision from b) as revision from u n""", s["node_id"], it, s["id"])
    return {"node": node_from(row["node"]).model_dump(mode="json"), "revision": row["revision"]}


# —— 培训报告 ——
@router.get("/analytics/stories/{sid}/report")
async def report(sid: str, request: Request, version: str | None = None, range: str = "all",
                 player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await report_svc.get(P(request), s, version, range)


@router.post("/analytics/stories/{sid}/report/regenerate")
async def regenerate_report(sid: str, request: Request, version: str | None = None, range: str = "all",
                            player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return {"job": await report_svc.regenerate(P(request), A(request), s, version, range, player.id)}
