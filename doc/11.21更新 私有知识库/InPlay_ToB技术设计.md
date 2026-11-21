# InPlay ToB 技术设计：私有知识库（RAG）、有出处的故事、培训分析报告

> 2026-11-21 第一版。产品方案见同目录的《InPlay_ToB知识库与专业报告方案.md》（下称"方案"）；本文写**怎么实现**。
> 原则：在现有代码上做最小修改、尽量复用；故事不挂知识库时，所有行为与现在完全一致。

目录

1. 总体架构与数据流
2. 数据库设计（`0010_knowledge.sql`）
3. 知识库处理：解析、分层分块、向量化、知识点总结
4. 检索：范围限定 + 混合打分 + 小块找、大块用
5. 故事生成的改动（逐个 Agent）
6. 校验与规则引擎
7. 交互：选项、原话选项、填写题；选错的后果
8. 发布快照与播放器
9. 培训分析报告
10. 接口清单
11. 前端改动
12. 成本与性能（API 调用清单与防浪费措施）
13. 测试清单
14. 实施顺序

---

## 1. 总体架构与数据流

```
                 ┌──────────────── 知识库页（作者） ────────────────┐
  上传 TXT ──▶ POST /api/kb/{id}/documents ──▶ generation_jobs(kb_index, bulk)
                                                     │
                                   worker: run_kb_index（引擎 systems/knowledge）
                                   解析 → 分层分块 → 向量化（缓存）→ 知识点总结
                                                     │
                                  kb_documents / kb_chunks / kb_categories / kb_points
                                                     │（处理一次，所有故事复用）
  ┌──────────── 制作故事（作者） ───────────┐        │
  首页高级设置 / 角色页：选知识库 + 知识点  ──▶ story_kbs（故事 ⟷ 知识库 多对多）
                                                     │
  现有任务 intent_characters / storyline ── worker 读取 story_kbs ──▶ deps.knowledge
       设定、角色、文字版故事、规划：只拿"分类 + 知识点标题/摘要"
       按幕建图：只拿本幕知识点
       场景写作：只在本场景知识点的来源段落里检索原文 → 引文、判定、填写题规则
       校验：引文子串、判定一致、知识点全覆盖、结构规则 → 修复 / 代码兜底
                                                     │
  发布 ──▶ story_versions.graph_json（带知识点、引文原文、判定、交互、出局原因）
                                                     │
  播放器（员工）：本地判分、出局说明、结局复盘 ──▶ play_events（choice + meta）
                                                     │
  看板 ──▶ 统计（按分类 / 知识点 / 判定）──▶ 报告模板 + AI 文字（任务 report，缓存）
```

模型调用都经过现有的 `LLMRouter` / `StructuredCaller`（文字）和新增的 embedding 角色，默认全部走 OpenAI Key。

## 2. 数据库设计（`db/migrations/0010_knowledge.sql`）

```sql
create extension if not exists vector;
create extension if not exists pg_trgm;   -- 关键词补充检索（第 4 节）

create table knowledge_bases (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references profiles(id) on delete cascade,
  name        text not null,
  domain      text not null default '',          -- 例："金融合规""财务内控"
  status      text not null default 'empty',     -- empty / indexing / ready / failed
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table kb_documents (
  id            uuid primary key default gen_random_uuid(),
  kb_id         uuid not null references knowledge_bases(id) on delete cascade,
  title         text not null,                   -- 默认取文件名
  kind          text not null default 'txt',     -- 预留 pdf / docx / csv
  content       text not null,                   -- 规范化后的全文（统一换行，去 BOM）；出处定位以它为准
  content_hash  text not null,                   -- sha256(content)：没变就不重新处理
  lines         integer not null,
  status        text not null default 'pending', -- pending / ready / failed
  error         text,
  created_at    timestamptz not null default now(),
  unique (kb_id, content_hash)
);

create table kb_categories (            -- L1：分类（默认来自 # 一级章节）
  id               uuid primary key default gen_random_uuid(),
  kb_id            uuid not null references knowledge_bases(id) on delete cascade,
  name             text not null,
  description      text not null default '',
  sort             integer not null default 0,
  edited_by_author boolean not null default false
);

create table kb_sections (               -- L2：小节（父块）
  id            uuid primary key default gen_random_uuid(),
  doc_id        uuid not null references kb_documents(id) on delete cascade,
  category_id   uuid references kb_categories(id) on delete set null,
  heading_path  text not null,           -- "礼品与招待 › 价值限额与申报"
  ord           integer not null,
  line_start    integer not null,
  line_end      integer not null,
  char_start    integer not null,
  char_end      integer not null
);

create table kb_chunks (                 -- L3：段落（子块，检索单位）
  id            uuid primary key default gen_random_uuid(),
  section_id    uuid not null references kb_sections(id) on delete cascade,
  ord           integer not null,
  text          text not null,
  text_hash     text not null,
  line_start    integer not null,
  line_end      integer not null,
  char_start    integer not null,          -- 在 kb_documents.content 里的位置
  char_end      integer not null,
  sentences     jsonb not null default '[]', -- [[char_start, char_end], ...]，句子边界（不单独成行存）
  embedding     vector(1536)
);
create index on kb_chunks using gin (text gin_trgm_ops);

create table kb_points (
  id               uuid primary key default gen_random_uuid(),
  kb_id            uuid not null references knowledge_bases(id) on delete cascade,
  category_id      uuid references kb_categories(id) on delete set null,
  title            text not null,
  summary          text not null,
  kind             text not null,          -- rule / procedure / definition / red_flag / example
  must_rule        text,                   -- 一句话硬性规定（可空）
  section_ids      uuid[] not null,        -- 来源小节（L2）
  chunk_ids        uuid[] not null,        -- 来源段落（L3），至少一个
  embedding        vector(1536),           -- 标题 + 摘要的向量（规划分组、清单搜索用）
  edited_by_author boolean not null default false,
  created_at       timestamptz not null default now()
);

create table embedding_cache (           -- 相同文本不重复调用向量化
  text_hash   text not null,
  model       text not null,
  embedding   vector(1536) not null,
  primary key (text_hash, model)
);

create table story_kbs (                 -- 故事 ⟷ 知识库，多对多
  story_id    uuid not null references stories(id) on delete cascade,
  kb_id       uuid not null references knowledge_bases(id) on delete restrict,
  point_ids   uuid[] not null default '{}',
  primary key (story_id, kb_id)
);

-- 现有表只加列
alter table nodes  add column point_ids   uuid[] not null default '{}',
                   add column citations   jsonb  not null default '[]',
                   add column interaction jsonb,                 -- null = 普通选项
                   add column is_gameover boolean not null default false,
                   add column ending_reason   text,
                   add column ending_citation jsonb;
alter table edges  add column assessment jsonb,
                   add column quote_ref  jsonb,
                   add column condition  text check (condition in ('pass', 'fail'));
alter table play_events add column meta jsonb;                   -- 填写题：{passed, hits:[要点]}
alter table stories add column report_cache jsonb;               -- {fingerprint, text, generated_at}
alter type job_system add value if not exists 'kb_index';
alter type job_system add value if not exists 'report';

-- 行级安全兜底（与 0006 一致）
alter table knowledge_bases enable row level security;  -- 其余新表同样处理
```

说明：

- `kb_chunks.embedding` 先不建向量索引：单个知识库通常几百到几千块，按 `section_id` 过滤后精确计算余弦距离只需毫秒级。超过约 5 万块时再加 HNSW 索引。
- `story_kbs.kb_id` 用 `on delete restrict`：被草稿故事引用的知识库不能直接删，接口先提示，作者确认后先解除关联。已发布故事不依赖这张表（第 8 节快照）。
- 引擎契约（Pydantic）同步增加：`contracts/knowledge.py`（新增）；`GraphNode` / `SkeletonNode` / `SceneContent` / `GraphEdge` 增加第 5 节列出的字段；TS 类型照现有方式导出。

## 3. 知识库处理（任务 `kb_index`）

### 3.1 触发与增量

- 上传 / 删除文件后入队 `kb_index`（bulk 队列，target = kb_id；同一知识库同时只跑一个，复用现有的锁）。
- 每个文件：`content_hash` 已存在且 `status = ready` → 跳过；新文件或内容变化 → 删除旧的 sections / chunks，重新处理。
- 知识点：只为新增或变化的小节提取；`edited_by_author = true` 的分类和知识点不覆盖、不删除（来源小节被删时标记"来源已失效"，等作者处理）。
- 进度沿用 `deps.progress(step, label, done, total)`，步骤：`parse` → `chunk` → `embed` → `points`；等待界面的步骤清单加一组 `kb_index` 的文案。

### 3.2 解析（TXT）

1. 用 UTF-8 解码（失败再试 GB18030），去 BOM，统一换行为 `\n`，去行尾空白。结果写入 `kb_documents.content`，之后所有字符位置都以它为准。
2. 逐行扫描：`^# ` → 一级标题（分类）；`^## ` → 二级标题（小节）；空行 → 段落分隔；其他 → 正文。也识别"第一章""一、"开头的行作为一级标题（中文制度常见写法）。

### 3.3 分层分块（推荐方案：按结构分三层）

| 层级 | 来源 | 存储 | 用途 |
|---|---|---|---|
| L1 分类 | `#` 一级章节 | `kb_categories` | 知识点分类、检索范围 |
| L2 小节（父块） | `##` 小节 | `kb_sections` | 知识点提取单位；检索命中后的上下文；出处弹窗显示整段 |
| L3 段落（子块） | 空行分隔的段落 | `kb_chunks` | 向量化与检索单位 |
| 句子 | 按 `。；！？` 切 | `kb_chunks.sentences` | 引文校验、精确定位与高亮 |

```python
MIN_CHARS, MAX_CHARS = 40, 500

def chunk_document(doc) -> list[Section]:
    sections = split_by_headings(doc)          # 没有 ## 时，整个一级章节算一个小节；
                                               # 连 # 都没有时，每约 1500 字切一个"小节"
    for sec in sections:
        paras = split_by_blank_lines(sec.body)
        paras = merge_short(paras, MIN_CHARS)  # 太短的段落并入下一段（最后一段并入上一段）
        chunks = []
        for p in paras:
            if len(p.text) <= MAX_CHARS:
                chunks.append(p)
            else:                              # 太长：按句子切，相邻两块重叠一句
                chunks += split_by_sentences(p, MAX_CHARS, overlap_sentences=1)
        for c in chunks:
            c.sentences = sentence_spans(c)    # 记录每句的字符起止
            c.line_start, c.line_end = to_lines(doc, c.char_start, c.char_end)
        sec.chunks = chunks
    return sections
```

边界情况：

- 标题行本身不进正文块，但写进 `heading_path`，并作为前缀加进向量化文本（"礼品与招待 › 价值限额与申报：……"），提高检索准确度。
- 列表项（以 `-`、`1.`、`（一）` 开头的连续行）视为同一段落。
- 表格或 CSV 内容（预留）：每行一块，`heading_path` 写表名和关键列。

### 3.4 向量化

- 模型：`text-embedding-3-small`，1536 维；`LLMRouter` 增加 embedding 角色（`OPENAI_EMBEDDING_MODEL`，默认上述模型），走 OpenAI Key。
- 向量化文本 = `heading_path + "：" + 段落正文`；`text_hash = sha256(model + 文本)`。
- 先查 `embedding_cache`，没有的才调用接口；每批最多 256 条或约 8 万 token；失败按现有重试规则退避。
- 示例模式（`LLM_PROVIDER=fake`）：用 `text_hash` 派生的确定性单位向量，测试可复现、不花钱。
- 知识点向量：`title + "：" + summary`，同样走缓存。

### 3.5 知识点总结（"模型自己总结所有节点供设计人选择"）

1. **map（cheap 模型）**：把相邻小节拼成约 3–4k token 一批（同一分类内的小节优先放在一起），每个小节带编号和段落编号。输出 `CandidatePoint[]`：`{title, summary, kind, must_rule?, section_refs, chunk_refs}`。
   - 提示词要点：一个知识点只讲一件事；`must_rule` 只在原文有明确"必须 / 不得 / 一律"时才写，并尽量用原话；`chunk_refs` 必须是给出的段落编号。
2. **代码校验**：`chunk_refs` 必须存在且属于给出的小节，否则丢弃该知识点；`must_rule` 必须能在来源段落里找到高度重合的句子（按字重合率 ≥ 0.8），否则清空（避免模型自编规定）。
3. **reduce（mid 模型，只输入候选知识点的标题、摘要、所在一级章节，不发原文）**：归入分类（优先沿用一级章节名），合并重复，统一命名；输出 `{categories[], points[{candidate_ids, title, category}]}`。合并后的知识点继承所有候选的来源。
4. 写库并计算知识点向量；`knowledge_bases.status = ready`。

## 4. 检索

### 4.1 范围限定（"沿着故事提取，不能随意提取"）

- 场景写作时的候选集合 = 本节点 `point_ids` 的来源小节里的全部段落（不跨到别的知识点，也不检索整个知识库）。
- 节点的 `point_ids` 只能取自 `story_kbs.point_ids`（故事选中的知识点），由建图阶段的代码校验保证。

### 4.2 混合打分

```
query = 节点标题 + 梗概 + 出边选项文字（拼成一段，向量化一次）
score(chunk) = 0.8 × cosine(query, chunk.embedding)
             + 0.2 × trigram_similarity(关键词, chunk.text)   -- 关键词：从 query 和知识点 must_rule 里抽出的数字、金额、期限、专有名词
取 score 前 3 个段落；cosine < 0.25 的不要（知识点的"代表段落"——chunk_ids 里的第一个——无论分数都保留，保证每个知识点至少有原文可引）
```

### 4.3 小块找、大块用（控制长度）

- 给模型的上下文默认是"命中段落 + 前后各一句"；所在小节总长 ≤ 600 字时直接给整个小节。
- 每个场景的知识库上下文合计上限约 1.5k token，超出时按分数从低到高丢弃；重复段落去重。
- 每个段落前加行号标记（`[L12–L14]`）和段落编号，要求引文"原样复制"，提高校验通过率。

## 5. 故事生成的改动

### 5.1 依赖注入

`workers/runner.py` 启动任务时多读一次 `story_kbs`，构造 `deps.knowledge: StoryKnowledge | None`：

```python
class StoryKnowledge(BaseModel):
    domain: str                         # 多个知识库时用"、"拼接
    categories: list[CategoryBrief]     # {name, points: [PointBrief]}
    # PointBrief: {ref, title, summary, kind, must_rule}；ref 是 p1、p2…… 的短编号
```

- **不给模型 uuid**：提示词里的知识点一律用 `p1`、`p2` 这类短编号，代码维护 `ref ↔ uuid` 映射（也省 token）。
- `deps.knowledge is None` 时，所有新增逻辑都不执行。

### 5.2 各 Agent（提示词版本号各加 1，知识库模式的段落用 `{% if knowledge %}` 包住）

| Agent | 新增输入 | 新增输出字段 | 代码兜底 |
|---|---|---|---|
| brief_composer | 领域、分类名、知识点标题 | `must_include` 含全部知识点标题 | — |
| character_writer | 领域、分类名（不给知识点清单） | 角色身份贴合企业组织 | — |
| treatment_writer | 分类 + 知识点标题和摘要 | 正文按"情境 → 两难 → 后果 → 升级 / 出局"串起知识点 | — |
| plot_planner | 分类 + 知识点（标题、摘要、must_rule）+ 知识点向量算出的相近分组建议 | `PlotOutline.knowledge_plan[{act, point_refs[], probe: choice\|input, on_wrong: escalate\|gameover}]` | 每个知识点都被安排；默认规则：有 must_rule → `gameover`，否则 `escalate`；缺的重做一次 |
| graph_builder | 本幕的 knowledge_plan 条目 | `SkeletonNode.point_refs`、`interaction_kind`；`SkeletonEdge.verdict_hint`、`condition`；出局结局 `is_gameover` | point_refs 只能取本故事选中的；出局结局不占结局名额（第 6.3 节） |
| scene_writer | 第 4 节检索到的原文（带行号和段落编号） | `citations[]`、每条出边的 `assessment`、`interaction`（填写题题干和 `answer_rule`）、原话选项的 `quote_ref`、出局结局的 `ending_reason` + `ending_citation` | 第 6 节全部校验 |
| 画面 | 不变 | — | — |

- 场景写作的提示词：静态前缀不变（便于缓存），知识库上下文放在"本节点"部分之后。
- 判定、填写题规则都在 scene_writer **同一次调用**里产出，不额外调用。

## 6. 校验与规则引擎（`systems/knowledge/checks.py` + `tools/graph_rules.py`）

### 6.1 引文与原话校验（确定性）

```python
def normalize(s):  # 全角半角统一、去空白、标点统一
    ...
def verify_quote(quote, chunk) -> tuple[int, int] | None:
    q = normalize(quote)
    if not (8 <= len(q) <= 80): return None
    i = normalize(chunk.text).find(q)
    return map_back(i, len(q)) if i >= 0 else None   # 返回原文中的字符起止
```

- 不通过的引文直接删除；节点 `narration` / `choice_setup` 中带有制度性表述（金额、期限、"必须 / 不得"）却没有任何合格引文时，这个场景重写一次（最多一次），仍不通过就保留正文、标记"缺少依据"提示作者。
- 原话选项：`quote_ref` 指向的段落必须包含选项文字（规范化后）；不包含时去掉 `quote_ref`，选项长度回到 16 字上限（超长则交给修复）。

### 6.2 判定一致性

- 出边 `assessment.point` 关联的知识点有 `must_rule` 时，代码把选项文字与规则做匹配（模型在 `assessment` 里须给 `violates_rule: bool`）；模型判"合规 / 中性"却 `violates_rule = true` 时改为 `violation`，`rationale` 直接用规则原文拼接（"违反规定：{must_rule}"），不再调用模型。
- `locked_by_author = true` 的判定和填写题规则，重新生成、修复时一律保留原值。

### 6.3 结构规则（`graph_rules.validate(..., knowledge=...)`，仅知识库模式）

| code（沿用现有契约的扩展方式，新增到 `IssueCode`） | 级别 | 规则 |
|---|---|---|
| `violation_to_good` | error | 判定 `violation` 的出边不能指向好结局，也不能经由全是合规的路线直接到好结局而不经过后果节点 |
| `escalation_no_recovery` | error | 升级情节（`on_wrong = escalate` 的错误出边指向的子图）里至少有一个合规出边 |
| `no_compliant_route` | error | 至少一条全程无 `violation` 的路线到达好结局 |
| `gameover_no_reason` | error | `is_gameover` 结局必须有 `ending_reason` 和合格的 `ending_citation` |
| `point_uncovered` | error | 选中的每个知识点至少出现在一个节点，且至少被一次选择或填写考查 |
| `input_edges` | error | 填写题节点恰好有 `pass`、`fail` 两条出边 |
| `gameover_count` | warn | 出局结局数不超过被考查知识点数 |

- 修复沿用现有流程：先给 `graph_repairer` 一轮（补丁只允许补节点 / 改出边判定 / 改指向），再由代码兜底：
  - `violation_to_good`：把该出边改指到同一知识点的出局结局（没有就新建一个，受场景上限约束）；
  - `point_uncovered`：在该知识点所在幕选一个普通节点，把它的一条出边改成考查该知识点（交给 scene_writer 重写这一个场景）；
  - 出局结局与场景总数上限冲突时，合并为一个"按原因区分文案"的出局结局（`ending_reason` 按入边分别存）。
- **出局结局不占作者设定的结局名额**：`node_count` 仍计入场景总数上限；`ending_count` 统计时排除 `is_gameover`。

## 7. 交互：选项、原话选项、填写题；选错的后果

### 7.1 节点交互（`nodes.interaction`）

```json
null                                        // 普通选项（现状）
{ "kind": "input",
  "prompt": "给供应商回复，说明你会如何处理这份礼物",
  "answer_rule": {
    "match": "keywords",                    // keywords | exact
    "must_include": [["申报", "登记"], ["婉拒", "退回", "交给合规"]],   // 每组里命中任意一个即可，组与组之间都要命中
    "must_not": ["先收下", "之后再说"],
    "exact": null                           // match = exact 时的标准答案（数字、编号）
  },
  "locked_by_author": false }
```

### 7.2 本地判分（播放器，`lib/player/grade.ts`）

```ts
function grade(text: string, rule: AnswerRule): { passed: boolean; hits: string[] } {
  const t = normalize(text);                               // 去空白、全半角统一、转小写
  if (rule.match === "exact") return { passed: t === normalize(rule.exact!), hits: [] };
  const hits = rule.must_include.map((g) => g.find((w) => t.includes(normalize(w)))).filter(Boolean);
  const bad = rule.must_not.some((w) => t.includes(normalize(w)));
  return { passed: hits.length === rule.must_include.length && !bad, hits };
}
```

- 判分结果选择 `condition = pass` 或 `fail` 的出边，照常上报一条 `choice` 事件（`edge_id` = 被走的那条边），并附 `meta: {passed, hits}`；**不上报玩家原文**。
- 后端 `play.ingest` 只接受白名单里的 `meta` 字段，丢弃其他内容。

### 7.3 选错的后果

| `on_wrong` | 结构 | 播放器表现 |
|---|---|---|
| `escalate` | 错误出边 → 升级情节（更难的两难，至少一个补救出边）→ 补救成功回到主线或中性结局 | 当时不提示；结局页"复盘"列出这一步的判定、理由和依据 |
| `gameover` | 错误出边 → `is_gameover` 结局 | 立即显示出局：原因 + 违反的规定 + 原文出处；"回到上一个分岔点"沿用现有按钮 |

## 8. 发布快照与播放器

### 8.1 快照（`services/publish.py` 生成 `graph_json`）

在现有快照结构上增加：

```json
{
  "knowledge": {
    "domain": "金融合规",
    "points": { "p1": {"title": "...", "category": "礼品与招待", "must_rule": "..."} },
    "sources": { "s1": {"kb": "示例银行行为准则", "doc": "demo_知识库_商业行为准则.txt",
                        "path": "礼品与招待 › 价值限额与申报", "lines": [27, 29],
                        "text": "（被引用段落的原文）"} }
  },
  "nodes": [{ "...": "现有字段",
              "points": ["p1"], "citations": [{"source": "s1", "quote": "...", "span": [12, 40]}],
              "interaction": null, "is_gameover": false, "ending_reason": null, "ending_citation": null }],
  "edges": [{ "...": "现有字段",
              "assessment": {"verdict": "violation", "point": "p1", "rationale": "...", "source": "s1"},
              "quote_source": null, "condition": null }]
}
```

- 只存**被引用的段落**原文，不存整个知识库；快照内用短编号，不暴露知识库内部 id。
- 知识库之后修改或删除，已发布的故事不受影响。

### 8.2 播放器

- 原话选项：引文样式，选项下方小字出处。
- 填写题：输入框 + 提交；判分在本地完成。
- 出局：结局页显示原因、规定和出处（点开看原文段落，高亮引用）。
- 结局复盘：本局走过的考查点列表（判定、理由、出处），数据全部来自快照，不请求接口。

## 9. 培训分析报告

### 9.1 统计（`services/metrics.py` 增加 `training_stats(story, version, range)`）

在现有 `_edge_rows` / `_node_rows` 的基础上，用快照里的 `assessment` / `points` / `categories` 分组：

| 指标 | 口径 |
|---|---|
| 知识点遇到次数 | 走进带该知识点的考查节点的次数（`node_enter`） |
| 做对率 | 该知识点考查中，选择 `compliant` 出边或填写题 `passed` 的比例 |
| 违规率 / 有风险率 | 选择 `violation` / `risky` 出边的比例 |
| 平均思考时长 | 考查节点的 `dwell_ms` 平均值 |
| 出局率 | 到达 `is_gameover` 结局的局数 / 总局数；按原因分组 |
| 重试改正率 | 出局后"回到分岔点"重选且改选合规的比例 |
| 补救成功率 | 进入升级情节后选择补救出边的比例 |
| 填写题漏点 | `meta.hits` 中缺失最多的要点（按要点名统计） |
| 分类掌握度 | 分类下知识点做对率按遇到次数加权平均 |

### 9.2 报告模板（前端 `components/dashboard/TrainingReport.tsx`，一个模板适用所有故事）

| 章节 | 数据 | 组件 |
|---|---|---|
| 一、概览 | 游玩人数、完成率、平均时长、出局率 + AI `overview` | `Ledger`、`TrendLine` |
| 二、分类与知识点掌握度 | 分类 → 知识点做对率 | 新增 `Bars`（分组横向条形，< 60% 标红） |
| 三、薄弱点 | 做对率最低的 3–5 个知识点 + AI `weaknesses` | `DataTable` |
| 四、决策路径与出局 | 流向图，选项按判定着色 | `StoryFlow`（加一个按判定着色的参数） |
| 五、风险行为分布 | 合规 / 有风险 / 违规占比；填写题通过率 | 新增 `StackBar` |
| 六、改进建议 | AI `actions` | 文本 |
| 附：方法与样本 | 样本量、口径、原型声明；< 10 局标"样本不足" | 文本 |

### 9.3 AI 文字（任务 `report`）

- 输入由 `services/report.py` 的 `build_report_input()` 组装，**只含白名单字段**：

```json
{ "domain": "金融合规", "story": "钥匙未至",
  "sample": {"plays": 42, "completion_rate": 0.71, "gameover_rate": 0.19},
  "points": [{"category": "礼品与招待", "title": "...", "must_rule": "...",
              "seen": 40, "correct_rate": 0.55, "violation_rate": 0.30, "avg_think_s": 12.4}],
  "top_mistakes": [{"option": "先收下，之后再处理", "scene": "晚宴之后", "rate": 0.38, "rationale": "..."}],
  "gameover_reasons": [{"reason": "...", "share": 0.6}],
  "input_misses": [{"point": "...", "missing": "申报", "share": 0.45}],
  "endings": [{"title": "...", "type": "good", "share": 0.4}] }
```

  不含 id、版本号、时间戳、玩家信息、玩家原文、知识库原文全文、模型名。
- 输出契约 `ReportText{overview, weaknesses[{category, point, evidence, diagnosis, recommendation}], strengths[], actions[]}`；mid 模型，一次结构化调用。
- 数字校验：从输出文字中提取百分比和次数，必须能在输入中找到（允许四舍五入误差 1%）；不符则重写一次，仍不符就删去含错误数字的句子。
- 缓存：`fingerprint = sha256(build_report_input() 的 JSON)`；与 `stories.report_cache.fingerprint` 相同就直接返回；作者点"重新分析"才强制重算。

## 10. 接口清单

| 方法 | 路径 | 请求 | 返回 |
|---|---|---|---|
| GET | `/api/kb` | — | `[{id, name, domain, status, documents, points, used_by}]` |
| POST | `/api/kb` | `{name, domain}` | 知识库 |
| PATCH / DELETE | `/api/kb/{id}` | `{name?, domain?}` | 知识库；被草稿引用时 409 + 故事列表 |
| POST | `/api/kb/{id}/documents` | multipart：TXT（≤ 5 MB） | `{document, job}` |
| DELETE | `/api/kb/documents/{did}` | — | `{job}`（增量处理） |
| GET | `/api/kb/{id}/outline` | — | `{categories:[{id, name, points:[{id, title, summary, kind, must_rule, sources:[{doc, path, lines}]}]}], used_by:[{story_id, title}]}` |
| PATCH | `/api/kb/categories/{cid}` | `{name?, description?, sort?}` | 分类 |
| PATCH | `/api/kb/points/{pid}` | `{title?, summary?, kind?, must_rule?, category_id?}`；合并：`{merge_into}` | 知识点 |
| GET | `/api/kb/chunks/{cid}` | — | `{doc, path, lines, text, section_text}`（仅作者） |
| GET / PUT | `/api/stories/{sid}/knowledge` | `{items:[{kb_id, point_ids[]}]}` | 同左 + 知识点标题 |
| PATCH | `/api/edges/{eid}/assessment` | `{verdict, rationale?, lock}` | 出边 |
| PATCH | `/api/nodes/{nid}/interaction` | `{interaction, lock}` | 节点 |
| GET | `/api/analytics/stories/{sid}/report` | `?version&range` | `{stats, charts, text, fingerprint, stale}` |
| POST | `/api/analytics/stories/{sid}/report/regenerate` | — | `{job}` |

- 所有知识库接口只允许所有者访问（复用现有的 `UserDep` 与所有者检查）。
- `POST /api/stories`（创建故事）增加可选字段 `knowledge: {items: [...]}`，创建时一并写入 `story_kbs`。

## 11. 前端改动

| 位置 | 改动 |
|---|---|
| 新页面 `app/knowledge/page.tsx` + `components/knowledge/*` | 知识库列表 → 详情（文件列表、上传、分类和知识点清单可编辑、被哪些故事使用、处理进度复用 `WaitingStage`） |
| `IdeaInput` 高级设置 | "添加知识库"多选 + 按分类勾选知识点（`KnowledgePicker` 组件，角色页复用） |
| 角色页 `StoryPrep` | 参数面板旁加 `KnowledgePicker`（确认角色前可改） |
| `NodeDrawer` | 出处标签、判定徽标（可改、可锁定）、填写题规则编辑；`SourcePopover` 原文弹窗 |
| `StoryMap` | 节点显示知识点小标签；出局结局红色描边 |
| 播放器 | 原话选项样式、填写题输入框、出局说明、结局复盘；`lib/player/grade.ts` |
| 看板 `StoryDashboard` | 新标签"培训报告"→ `TrainingReport`；`Charts.tsx` 加 `Bars`、`StackBar`；打印样式 |
| `lib/eta.ts` / `WaitingStage` | `kb_index`、`report` 的步骤和经验耗时 |
| `lib/queries.ts` | 知识库相关列表加入 `refreshStoryLists` 的刷新范围 |

## 12. 成本与性能

### 12.1 API 调用清单

| 环节 | 调用 | 频率 | 量级 |
|---|---|---|---|
| 知识库处理（一次性） | ① 段落向量化（text-embedding-3-small） | 新增或改动的文件；缓存命中不调用 | 50 页约 4 万 token，约 0.001 美元 |
| | ② 知识点向量化 | 同上 | 可忽略 |
| | ③ 逐节提取知识点（cheap） | 每批约 3–4k token 的小节一次 | 约原文 1–1.5 倍；50 页约 0.02 美元 |
| | ④ 归类合并（mid） | 每次增量处理一次 | 只发标题和摘要，几千 token |
| 生成故事 | ⑤ 查询向量化 | 每个场景一次 | 可忽略 |
| | ⑥ 设定、角色、文字版故事、规划多带知识点清单 | 每个故事约 6–9 次 | 每次多约 1k token（角色只带分类名） |
| | ⑦ 按幕建图多带本幕知识点 | 每幕一次 | 很小 |
| | ⑧ 场景写作多带检索原文（判定、填写题规则同一次产出） | 每个场景一次 | 每个场景 ≤ 1.5k token，合计约 2–3 万 token |
| | ⑨ 引文不合格重写、知识点覆盖修复 | 按需，每个场景最多一次 | 取决于失败率 |
| 游玩 | — | — | 0（本地判分） |
| 报告 | ⑩ AI 文字（mid） | 数据变化后手动"重新分析" | 每次 1–2k token 输入，有缓存 |

挂知识库的故事比现在每个多约 0.05–0.1 美元（主要是 ⑧）；知识库处理一次后所有故事复用。

### 12.2 防浪费措施（实现时逐条落实）

1. 场景写作只给"命中段落 + 前后各一句"，小节 ≤ 600 字才给整节；每场景知识库上下文 ≤ 1.5k token，去重。
2. 知识点清单按需给：角色只给领域和分类名；设定只给标题；规划给完整清单；建图只给本幕。
3. 提示词里知识点用 `p1` 这类短编号，不给 uuid。
4. 知识点提取把相邻小节拼成约 3–4k token 一批，减少重复的说明文字；归类合并只发标题和摘要。
5. 原文带行号、要求原样复制，先提高引文通过率；不合格引文直接删除，只有完全缺少依据时才重写，最多一次。
6. 判定与规定冲突时由代码改回、理由用规定原文拼接，不调用模型。
7. 报告按数据指纹缓存，只在手动"重新分析"时调用。
8. 结构化输出可用时不再把 JSON Schema 拼进提示词（此前已发现的重复发送问题），本次一并修复。
9. 发布审核跳过引自知识库的原文片段，只审模型生成的部分。
10. 文件指纹 + 向量缓存，未变化的文件、相同文本不重复处理和向量化；作者确认过的知识点不重新提取。

### 12.3 性能

- 检索：按小节过滤后精确计算距离，单个场景 < 50 ms；与现有并行写场景同时进行，不增加关键路径。
- 知识库处理：50 页文档约 1–2 分钟（主要是知识点提取，小节批次并行，复用文字调用的并发上限）。
- 报告：统计 SQL 与现有看板同量级；AI 文字约 10–20 秒，走 fast 队列，页面先显示统计和图表，文字到达后再填入。

## 13. 测试清单

引擎（`packages/engine/tests/`）：

- 分块：标题识别（`#`、`##`、"第一章""一、"）、短段合并、长段按句切与重叠、行号与字符位置精确、无标题文件的退化切法。
- 增量：同一文件重复上传不重新处理；改动一个小节只重提取该小节；作者确认的知识点不被覆盖；向量缓存命中不调用接口（假向量计数）。
- 知识点：`chunk_refs` 不存在时丢弃；`must_rule` 原文重合率不足时清空。
- 检索：候选范围只含选中知识点的来源小节；代表段落一定在结果中；上下文长度上限生效。
- 校验：引文子串校验（含全半角、空白差异）；原话选项校验；判定与规定冲突改回；作者锁定不被覆盖。
- 结构规则：第 6.3 节每条规则各一个正反例；出局结局不计入结局名额但计入场景上限。
- 全流程（假模型 + 内存存储）：挂 demo 知识库生成故事，选中知识点 100% 被考查，引文 100% 可在原文找到。

API（`apps/api/tests/`）：

- 知识库接口的所有者隔离；被草稿引用时删除返回 409。
- 创建故事带 `knowledge`、`PUT /knowledge` 的多对多读写。
- 发布快照含 `knowledge.sources` 且只含被引用段落。
- 游玩事件 `meta` 白名单（多余字段被丢弃，不存原文）。
- 报告：`build_report_input()` 输出不含任何 uuid、版本号、时间戳（正则断言）；数字校验；缓存命中。

前端（`apps/web/tests/`）：

- `grade()`：关键词组、禁用词、精确匹配、全半角。
- 报告模板：无数据 / 样本不足 / 正常三种状态渲染。

## 14. 实施顺序

| 步骤 | 内容 | 依赖 |
|---|---|---|
| 1 | 迁移 `0010`；pgvector（Supabase 启用扩展；测试库换 `pgvector/pgvector:pg17`）；契约与 TS 类型 | — |
| 2 | 知识库：解析、分块、向量化与缓存、知识点总结、`kb_index` 任务、知识库接口 | 1 |
| 3 | 知识库页与 `KnowledgePicker`；用 demo 知识库验收（P0） | 2 |
| 4 | `story_kbs` 与创建故事；`deps.knowledge`；各 Agent 提示词；检索 | 2 |
| 5 | 校验与规则引擎、结构规则与代码兜底；填写题与出局结构 | 4 |
| 6 | 工坊展示（出处、判定、填写题编辑）；发布快照；播放器（原话选项、填写题、出局、复盘）（P1） | 5 |
| 7 | 统计、报告模板、AI 文字与缓存（P2） | 6 |
| 8 | 用正式的场景 A、B 文件各生成一个完整故事并评估（P3） | 7 |

每一步完成后跑全部测试，并在浏览器里用示例模式走一遍；涉及真实模型的验证只做最小调用并报告费用。
