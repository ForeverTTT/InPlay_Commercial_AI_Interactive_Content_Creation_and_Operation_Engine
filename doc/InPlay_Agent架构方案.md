# InPlay Agent 架构方案

> **2026-10-29 更新：身份方案已改为账号登录**（用户名 + 邮箱验证码 + 密码；没登录也能游玩社区故事）。详见 `InPlay_工程架构设计.md` 第 20 节。本文中"游客 ID / 不做登录 / `X-InPlay-User`"的描述以第 20 节为准。


> 对应文档：`InPlay_项目思路.md`（产品全貌）、`InPlay_MVP方案.md`（MVP 的界面、接口、工作流）、`InPlay_数据库设计.md`（数据层）、`InPlay_工程架构设计.md`（引擎的端口接口、依赖容器、各系统入口函数的代码签名）。本文件只描述生成引擎：agent 怎么用 LangGraph 搭建、每个 agent 输出什么、agent 之间怎么通信。
>
> 最后更新：2026-10-28

---

## 目录

1. [总体思路](#1-总体思路)
2. [结构化输出的契约](#2-结构化输出的契约)
3. [① 意图理解系统](#3--意图理解系统-intentsystem)
4. [② 角色设计系统](#4--角色设计系统-charactersystem)
5. [③ 故事设计系统](#5--故事设计系统-storysystem)
6. [④ 画面生产系统](#6--画面生产系统-visualsystem)
7. [任务运行和通信](#7-任务运行和通信)
8. [模型路由和成本](#8-模型路由和成本)
9. [消融开关](#9-消融开关)
10. [代码目录和分工](#10-代码目录和分工)

---

## 1. 总体思路

**结构**：4 个 agent 子系统（都是 LangGraph 子图），子系统内部由多个 agent 节点组成。**每个阶段是一次独立的运行（一个生成任务）**，阶段之间由用户的"确认"串起来。

```
用户想法 ─▶ [任务 intent_characters]  ① 意图理解 ──StoryBrief──▶ ② 角色设计 ──▶ 角色草稿
                                                                                  │ 用户改设定、编辑角色（普通接口）
                                                                                  │ 确认角色 → 锁定
                                                                                  ▼
            [任务 storyline]          ③ 故事设计（故事线架构 → 内容生产）──▶ 故事地图草稿
                                                                                  │ 用户编辑地图（普通接口）
                                                                                  │ 确认故事线
                                                                                  ▼
            [任务 visual]             ④ 画面生产 ──▶ 场景图 ──▶ 可以试玩和发布
```

**三条通信原则**
1. **系统之间靠"产物"通信，不互相发消息**。每个系统产出一个结构化、有版本号的产物（Pydantic 模型），存进 Postgres；下游系统**只读**上游产物，不能修改。
2. **系统内部靠子图状态通信**。子图内的 agent 共享一个类型明确的状态对象，"写作 → 审查 → 修改"这类循环用条件边实现。
3. **人在环靠"阶段 + 确认接口"，不靠长时间暂停**。每次运行启动时从 Postgres 读取最新的产物和草稿，结束时写回 Postgres。用户的编辑和确认都走普通接口；确认接口负责投递下一阶段的任务。这样用户隔几天再回来也没有问题，**Postgres 是唯一的数据来源**，不用 `interrupt` 长时间挂起。

**依赖关系**

| 系统 | 读取 | 产出 | 存在哪里 |
|---|---|---|---|
| ① 意图理解 | 用户想法（P1 起加追问的回答） | StoryBrief | `story_briefs` |
| ② 角色设计 | StoryBrief | 角色（确认后锁定） | `characters`、`assets` |
| ③ 故事设计（故事线 + 内容） | StoryBrief + 锁定的角色（P2 起再加 GenerationDefaults） | 故事地图草稿 | `plot_outlines`、`nodes`、`edges` |
| ④ 画面生产 | StoryBrief（画风）+ 角色头像（参考图）+ 故事地图草稿 | 每个节点的场景图 | `assets`、`nodes.image_asset_id` |

**任务一览**

| 任务 | 运行什么 | 队列 | 什么时候触发 |
|---|---|---|---|
| `intent_characters` | ① + ② | bulk | `POST /stories`；重新生成角色时只跑 ② |
| `storyline` | ③ | bulk | 确认角色；重新生成故事线 |
| `visual` | ④ | bulk | 确认故事线；"重绘 N 个节点" |
| `complete_character` | 角色补全小图 | fast | 续写简介 |
| `avatar` | 单个头像 | fast | 重绘头像 |
| `fill_node` | 单节点内容小图 | fast | 续写这一段 |
| `render_node` | 单节点画面 | fast | 重绘某个节点 |

---

## 2. 结构化输出的契约

所有 agent 都**只输出 Pydantic 模型**，不输出自由文本。这些模型放在 `engine/contracts/` 下，**是故事地图格式的唯一来源**：由它导出 JSON Schema 到 `packages/story-schema/`，再生成前端用的 TS 类型。字段名和数据库一致。

```python
# contracts/brief.py
class StoryBrief(BaseModel):
    title_candidates: list[str]            # 2–3 个标题备选；默认用第一个，用户可以在设定卡里改
    logline: str                           # 一句话简介
    genre: str                             # 题材：悬疑 / 恋爱 / 冒险 / 教育……
    purpose: Literal["entertain", "educate", "promote", "other"]
    setting: Setting                       # 时间、地点、世界规则
    tone: str                              # 基调
    themes: list[str]
    must_include: list[str]                # 想法里明确要求出现的元素
    must_avoid: list[str]                  # 想法里明确不要的内容
    target_shape: TargetShape              # 节点数（12–20）、结局数（3–5）、深度（4–7 步）、预计时长（5–8 分钟）
    art_style: ArtStyle                    # 画风描述，可直接用作生图提示词
    language: str
    open_questions: list[str] = []         # 仍不确定的点（已用默认值补上）
    safety: SafetyFlags
# 用户在设定卡里修改标题、简介、基调、画风后，存成新版本的 StoryBrief

# contracts/characters.py
class CharacterProfile(BaseModel):
    key: str                               # 临时 key，由 LLM 生成；写库时由数据库分配 uuid
    name: str
    role: str                              # 身份
    narrative_function: Literal["protagonist", "ally", "antagonist", "mentor", "foil", "other"]
    personality: list[str]
    motivation: str
    secret: str | None
    speech_style: str                      # 说话风格，写对白时会用到
    relationships: list[Relation]          # 和其他角色的关系；写库后 target 换成角色 uuid
    bio: str
    appearance: str                        # 外貌描述，用于生成头像
    is_user_created: bool = False

class CharacterBible(BaseModel):           # 由 characters 表组装，供下游只读使用
    locked: bool                           # 等于 stories.characters_locked_at 不为空
    characters: list[CharacterProfile]     # 每个角色带 id 和 avatar_url

# contracts/plot.py
class PlotOutline(BaseModel):
    central_conflict: str
    acts: list[Act]                        # 每一幕包含若干 beat
    branch_plan: list[BranchPoint]         # 在哪里分叉、每个分支探索什么、在哪里汇合
    endings_plan: list[EndingPlan]         # 结局类型和触发条件（3–5 个）
    must_include_coverage: dict[str, str]  # 每个 must_include 由哪个 beat 来覆盖

# contracts/graph.py
class SkeletonNode(BaseModel):
    key: str
    title: str
    summary: str
    act_ref: str
    beat_ref: str
    character_ids: list[str]               # 只能引用锁定的角色
    is_ending: bool = False
    ending_type: Literal["good", "neutral", "bad"] | None = None

class SkeletonEdge(BaseModel):
    from_key: str
    to_key: str
    label: str                             # 选项文字

class GraphChunk(BaseModel):               # 按幕分块输出，前端的地图一幕一幕展开
    act_ref: str
    nodes: list[SkeletonNode]
    edges: list[SkeletonEdge]              # 每条边放在它的终点所在的那一块里输出，不会有悬空的边

class GraphPatch(BaseModel):               # 修复用的补丁操作
    ops: list[PatchOp]                     # add_node / add_edge / remove_edge / retarget_edge / set_ending

# contracts/scene.py
class DialogueLine(BaseModel):
    speaker: str | None                    # 角色 id，旁白时为 None
    text: str

class SceneContent(BaseModel):
    node_id: str
    narration: str                         # 场景描述
    lines: list[DialogueLine]
    mood: str
    choice_setup: str                      # 让出边的选项在剧情上顺理成章
    visual_brief: VisualBrief              # 交给画面系统：场景、出场角色、构图、光线

# contracts/review.py
class Issue(BaseModel):
    rule: str
    target: str
    severity: Literal["error", "warn"]
    message: str

class ReviewReport(BaseModel):
    passed: bool
    issues: list[Issue]
```

**统一的结构化调用**（`engine/llm/structured.py`）
- 通过 `llm.with_structured_output(Model, method="json_schema" 或 "function_calling")` 调用模型。
- Pydantic 校验失败时，把错误信息喂回模型重试，最多 2 次；仍然失败就把节点标记为 failed，交给上层处理。
- **ID 由数据库生成，不让 LLM 生成**：LLM 只输出临时 `key`，写库时由数据库生成 uuid，代码维护一张 key → uuid 的对应表，避免引用错乱。
- 用回调统一记录每次调用的 token 数、耗时和成本（写入 `llm_calls`）。

---

## 3. ① 意图理解系统 `IntentSystem`

**读取**：用户想法（P1 起加追问的回答）。**产出**：`StoryBrief`。

```
START → intent_parser → safety_gate ─(不合规)─▶ END（拒绝并给出原因）
                           │
                           ├─(P1：追问开关打开，且关键信息缺失，且还没追问过)─▶ clarifier ─▶ END
                           │        （推送 clarify_questions；用户回答后开始新的一次运行）
                           ▼
                      brief_composer ─(P1)─▶ brief_reviewer ─(不通过，≤ 1 轮)─▶ brief_composer
                           ▼
                          END → StoryBrief 写入 story_briefs，推送 brief_ready → 同一个任务接着运行 ② 角色设计
```

| 节点 | 类型 | 做什么 | 期 |
|---|---|---|---|
| intent_parser | LLM，结构化输出 `IntentDraft` | 从想法里抽取题材、用途、设定、基调、必须包含和必须避免的内容、长度偏好、画风暗示，并给每个字段一个置信度 | P0 |
| safety_gate | 规则 + 审核接口 | 拦截违规题材 | P0 |
| brief_composer | LLM（强模型），输出 `StoryBrief` | 合成完整的故事设定；没有把握的地方用默认值补上，并写进 `open_questions` | P0 |
| gap_detector | 代码 | 判断关键字段（主角是谁、核心冲突、用途）的置信度是否太低 | P1 |
| clarifier | LLM，输出 `ClarifyQuestions` | 最多问 2 个问题，每个问题都附带"默认答案"，用户可以直接跳过 | P1 |
| brief_reviewer | 代码 + LLM，输出 `ReviewReport` | 检查 must_include 是否都被保留、target_shape 是否合理、画风描述能否直接用来生图 | P1 |

---

## 4. ② 角色设计系统 `CharacterSystem`

**读取**：`StoryBrief`。**产出**：角色（写入 `characters`），以及每个角色的头像。

```
START → cast_planner ──Send(每个角色位一个)──▶ character_writer（并行）──▶ cast_assembler（写库，推送 character_added）
                                                                              │
                                                     (P1) cast_reviewer ─(不通过，≤ 2 轮)─▶ character_writer（只重写有问题的角色）
                                                                              │
                                                         ──Send(每个角色一个)──▶ avatar_generator（并行，推送 avatar_ready）
                                                                              ▼
                                                                    END（stage = characters）
```

**这次运行结束以后**，用户的编辑都走普通接口，不重新运行整个系统：
- **修改、删除、新增角色**：直接写 `characters` 表。角色总数 2–6 个；删除角色时，接口同时清理其他角色和它之间的关系。
- **续写简介**：`complete_character` 小图，只运行 character_completer。
- **重绘头像**：`avatar` 任务，只运行 avatar_generator。修改外貌或画风后不会自动重绘。
- **确认角色**：由接口完成，不经过引擎。接口先检查所有头像都已生成、角色数在 2–6 之间，再设置 `stories.characters_locked_at`（之后数据库触发器拒绝对角色的任何修改），最后投递 `storyline` 任务。

| 节点 | 类型 | 做什么 | 期 |
|---|---|---|---|
| cast_planner | LLM，输出 `CastPlan` | 决定 3–5 个角色位：每个角色位的叙事功能、和核心冲突的关系，以及由哪个角色位覆盖哪个 must_include | P0 |
| character_writer | LLM（便宜模型），输出 `CharacterProfile` | 通过 `Send` 并行，每个角色位一个；只读取 StoryBrief 和自己的角色位 | P0 |
| cast_assembler | 代码 | 汇总所有角色，补全关系图，写库 | P0 |
| avatar_generator | 工具节点（生图） | 画风 + 外貌描述 → 头像，并固定随机种子；推送 `avatar_ready` | P0 |
| character_completer | LLM | 为用户新增或修改的角色补全**空着的字段**（简介、性格、外貌、说话风格），**不修改用户已经填写的字段** | P0 |
| cast_reviewer | 代码 + LLM，输出 `ReviewReport` | 检查角色之间有没有区分度、关系是否双向一致、是否符合基调和必须避免的内容、外貌描述能否用来生图。**只在第一次生成时运行，不审查用户编辑过的角色** | P1 |

---

## 5. ③ 故事设计系统 `StorySystem`

**读取**：`StoryBrief` + 锁定的角色（P2 起再加 `GenerationDefaults`）。**产出**：故事地图草稿（`nodes`、`edges`）。

内部分成两个子图：**故事线架构**（骨架）和**内容生产**（每个节点的内容），在同一个 `storyline` 任务里先后运行。运行期间，接口拒绝对这个故事的节点和边的编辑（地图只读）。

### 5.1 故事线架构子图 `StorylineArchitecture`

```
START → context_builder → plot_planner ─(P1)─▶ plot_reviewer ─(不通过)─▶ plot_planner
                                │
                          graph_builder（按幕循环：每次输出一个 GraphChunk）
                                │  每一块：增量校验（代码）→ 写库 → 推送 node_added / edge_added
                                │（所有幕完成）
                          graph_validator（代码，完整校验）──(有 error 且还没修复过)──▶ graph_repairer（LLM → GraphPatch）──▶ apply_patch（代码）──▶ graph_validator
                                │（通过，或修复轮数已用完）
                                ▼
                          进入 5.2 内容生产（剩余的问题用 validation 事件推给前端标红）
```

| 节点 | 类型 | 做什么 | 期 |
|---|---|---|---|
| context_builder | 代码 | 从上游产物里**只挑需要的字段**组成上下文包：设定的关键字段 + 角色的精简卡片（名字、功能、动机、关系），控制 token 用量 | P0 |
| plot_planner | LLM（强模型），输出 `PlotOutline` | 核心冲突、分幕和 beat、分叉和汇合计划、结局计划；每个 must_include 都要映射到某个 beat | P0 |
| graph_builder | LLM，输出 `GraphChunk` | **按幕分块生成**，每生成一块就校验并推送，所以前端的地图会一幕一幕地展开；每条边放在它的终点所在的那一块里输出；遵守规模（节点 12–20、结局 3–5、深度 4–7）和出边 2–4 条等规则 | P0 |
| 增量校验 | **纯代码** | 只检查：引用的节点和角色存在、没有形成环、说话人合法 | P0 |
| graph_validator | **纯代码**（`tools/graph_rules.py`） | 完整校验。**错误**：DAG、唯一起点、非结局节点出边 2–4 条、两个节点之间最多一条边、至少 2 个结局且没有出边、所有节点可达、没有死路、引用的角色存在。**警告**：节点 12–20、结局 3–5、深度 4–7（AI 生成时 repairer 也会修警告；用户编辑后只提示） | P0 |
| graph_repairer | LLM，输出 `GraphPatch` | 只根据校验发现的问题输出最小的补丁操作，不重写整张图；P0 修复 1 轮 | P0 |
| apply_patch | 代码 | 执行补丁并写库，推送新增的 `node_added` / `edge_added` | P0 |
| plot_reviewer | 代码 + LLM | 检查 must_include 是否全部覆盖、结局数是否符合要求、分叉之间是否真的有差别 | P1 |

### 5.2 内容生产子图 `SceneProduction`

```
START → topo_planner（代码：按拓扑序把节点分层）
           │
     对每一层：Send(每个节点一个) ─▶ scene_writer（并行）─▶ 写库，推送 node_content
           │（所有层完成）
     (P1) continuity_checker（抽样路线 + 代码检查）──(有问题，≤ 1 轮)──▶ scene_writer（只重写有问题的节点）
           ▼
         END（stage = storyline）
```

| 节点 | 类型 | 做什么 | 期 |
|---|---|---|---|
| topo_planner | 代码 | 按拓扑序分层。**前驱节点写完了，后继节点才开始写**，这样后继节点能读到前驱的实际内容 | P0 |
| scene_writer | LLM（中档模型），输出 `SceneContent` | 输入：设定精简版、出场角色的完整卡片（含说话风格）、本节点摘要、**所有前驱节点的摘要和它们指向本节点的选项文字**、本节点出边的选项文字（用来铺垫选择）。对白的说话人只能从锁定的角色里选 | P0 |
| continuity_checker | 代码 + LLM | 代码检查：说话人是否合法、出场角色是否一致。LLM 检查：从起点到各结局抽样 N 条路线，把整条路线的内容串起来，看有没有前后矛盾 | P1 |

**内容安全**不放在生成流程里，而是在**发布前检查**时调用 `tools/moderation.py`，结果写进 `story_versions.publish_checks`。

### 5.3 用户编辑之后
用户在地图上拖拽、加节点、加边、改文字以后，这些改动通过接口直接写进草稿，**不重新跑整个系统**。另外提供几个小入口：
- **`fill_node`**（对某个节点点"续写这一段"）：context_builder → scene_writer（单个节点）→（P1）continuity_checker（只检查这个节点的邻居）。
- **`validate_graph`**：纯代码，直接在接口里同步运行 graph_rules，不进队列。
- **`rewrite_nodes`**（P1，叙述者面板）：根据用户的一句话，只改写所选节点的内容，不改动结构。

---

## 6. ④ 画面生产系统 `VisualSystem`

**读取**：`StoryBrief`（画风）+ 角色头像 + 故事地图草稿。**产出**：每个节点的场景图。

```
START → select_dirty_nodes（代码：只挑 image_status = dirty 的节点）
     ──Send(每个节点一个)──▶ prompt_builder（LLM → ImagePrompt：构图、光线、出场角色 → 对应的参考头像 asset id）
                           ─▶ image_generator（工具：统一画风 + 参考图 + 固定种子）─▶ 写库，推送 image_ready
                           ─▶ (P1) image_checker（用视觉模型检查人物是否和头像一致，不一致就重画一次）
     ─▶ END（第一次完成时 stage = rendered）
```

| 节点 | 类型 | 做什么 | 期 |
|---|---|---|---|
| select_dirty_nodes | 代码 | 只处理待重绘的节点。**会让节点变成待重绘的修改**：场景描述、出场角色、画面描述发生变化，或者是新增的节点；改标题、对白、选项文字不会 | P0 |
| prompt_builder | LLM，输出 `ImagePrompt` | 把 `SceneContent.visual_brief` 和画风合成生图提示词，并找出出场角色对应的参考头像 | P0 |
| image_generator | 工具节点 | 调用生图接口，固定种子；推送 `image_ready` | P0 |
| image_checker | 视觉模型 | 检查画面里的人物是否和头像一致，不一致就重画一次 | P1 |

**生图服务**：通过 OpenRouter 调用 `qwen/qwen-image-2.1-turbo`，支持最多 4 张参考图和固定种子，所以一个场景最多用 4 个出场角色的头像作参考。头像存在数据库里，生图时读出来转成 base64 传过去；生成的图片也直接存回数据库（见数据库设计第 13 节）。效果不理想时换 OpenRouter 上其他支持参考图的模型（只改配置），或加强外貌描述；评估里如实报告角色一致性的分数。

---

## 7. 任务运行和通信

### 7.1 运行状态
每次运行有一个自己的状态对象。产品的阶段只看 `stories.stage`（见 MVP 方案第 3 节），运行状态里不单独维护阶段。

```python
class RunState(TypedDict):
    story_id: str
    job_id: str
    brief: StoryBrief | None                  # 启动时从 Postgres 读取，只读
    characters: CharacterBible | None         # 启动时读取；锁定后只读
    graph: StoryGraph | None                  # 启动时读取最新草稿
    defaults: GenerationDefaults | None       # 数据飞轮第三层（P2）
    flags: FeatureFlags                       # 功能开关和消融开关
    cost: CostLedger
```

### 7.2 四种通信方式
| 通信对象 | 方式 |
|---|---|
| 系统和系统之间 | **Postgres 里的产物**。上游写入，下游只读；每个产物都带 version 和 hash，下游记录自己用的是哪个版本 |
| 系统内部的 agent 之间 | **子图状态**加条件边，实现"写作 → 审查 → 重写"的循环；并行任务用 `Send` 分发，用 reducer 汇总 |
| agent 和前端 | 节点内部用 `get_stream_writer()` 写出自定义事件；worker 收到后**先写 Postgres，再写进 Redis Stream**；SSE 接口从 Stream 读取并推给前端 |
| 用户和 agent | **不直接通信**。用户的编辑和确认走普通接口写 Postgres；确认接口投递下一阶段的任务 |

### 7.3 推送给前端的事件
| 事件 | 来自 | 期 |
|---|---|---|
| `brief_ready` | ① brief_composer | P0 |
| `character_added` / `avatar_ready` | ② cast_assembler / avatar_generator | P0 |
| `node_added` / `edge_added` | ③ graph_builder、apply_patch | P0 |
| `node_removed` / `edge_removed` | ③ apply_patch（修复补丁删除节点或边时） | P0 |
| `progress` | 各系统（例如"画面 12 / 18"） | P0 |
| `node_content` | ③ scene_writer | P0 |
| `validation` | ③ graph_validator（P1 起加 continuity_checker） | P0 |
| `image_ready` | ④ image_generator | P0 |
| `stage_changed` / `error` / `done` | 任务运行器 | P0 |
| `clarify_questions` | ① clarifier | P1 |
| 逐字输出（token） | 续写、叙述者面板，走 Redis Pub/Sub | P1 |

### 7.4 接口和任务的对应关系
| 接口 | 触发什么 |
|---|---|
| `POST /stories {idea}` | 投递 `intent_characters`（① + ②） |
| `POST /stories/{id}/clarify`（P1） | 投递新的一次 `intent_characters` |
| `PATCH /stories/{id}`（改设定） | 直接写一个新版本的 StoryBrief（source = user）并同步 `stories.title / logline`，不经过引擎；角色锁定后拒绝修改基调和画风 |
| `POST /stories/{id}/characters/regenerate` | 投递 `intent_characters`，沿用已有的 StoryBrief，只跑 ② |
| 角色增删改 | 直接写 Postgres，不经过引擎 |
| `POST /characters/{cid}/complete` | `complete_character` |
| `POST /characters/{cid}/avatar` | `avatar` |
| `POST /stories/{id}/characters/confirm` | 接口锁定角色 → 投递 `storyline` |
| `POST /stories/{id}/storyline/regenerate` | `storyline` |
| 节点和边的编辑 | 直接写 Postgres（生成期间拒绝） |
| `POST /nodes/{nid}/fill` | `fill_node` |
| `POST /stories/{id}/graph/validate` | 接口内同步运行 graph_rules |
| `POST /stories/{id}/storyline/confirm` | 投递 `visual` |
| `POST /stories/{id}/render` | `visual`（只处理待重绘的节点） |
| `POST /nodes/{nid}/render` | `render_node` |
| `POST /stories/{id}/narrator`（P1） | `rewrite_nodes` |

### 7.5 生成任务在哪里运行
API 收到请求后，写一条 `generation_jobs`（唯一索引防止重复），投进 arq 的 fast 或 bulk 队列；worker 执行 LangGraph，先写 Postgres，再把事件写进 Redis Stream；SSE 接口从 Stream 读取并推给前端。断线重连时，前端先拉快照再接增量，所以进度不会丢。卡住的任务由定时任务 `reconcile_jobs` 重新投递或标记为失败。

**P0 不用 checkpointer**：一次运行失败就整体重试（`attempts + 1`）。P1 起可以加 `PostgresSaver`，让失败的运行从最后一个成功的节点继续（`thread_id = job_id`）。

---

## 8. 模型路由和成本

| 节点 | 模型 |
|---|---|
| brief_composer、plot_planner、graph_builder、graph_repairer | 强模型（`deepseek/deepseek-v4-pro`，经 OpenRouter） |
| character_writer、scene_writer、character_completer | 中档或便宜模型，并行调用 |
| 各种 reviewer、continuity_checker（P1） | 中档模型；规则能做的检查一律用代码做 |
| safety_gate、发布前的内容安全 | 审核接口或小模型 |
| image_checker（P1） | 视觉模型（`qwen/qwen3-vl-30b-a3b-instruct`，经 OpenRouter） |
| avatar_generator、image_generator | 生图模型（`qwen/qwen-image-2.1-turbo`，经 OpenRouter） |

所有模型都通过 OpenRouter 调用，模型 id 在 `.env` 里配置（见 `InPlay_配置指南.md` 第 4 节）；中档默认 `deepseek/deepseek-v4-pro`（关闭思考模式后比 flash 快约一倍），便宜档 `deepseek/deepseek-v4-flash`。

- 每个系统都设置最大循环轮数：repairer 1 轮（P0）；reviewer 2 轮、continuity 1 轮（P1），防止死循环和成本失控。
- `CostLedger` 记录每个节点的 token 数和图片数，用来汇报"每个故事的创作成本"（目标 ≤ 5 元，不含重绘）。

---

## 9. 消融开关

**消融实验只在 `eval/` 里运行**：由脚本直接调用引擎，不经过接口和数据库，所以不受角色锁定触发器等线上规则的影响。

`FeatureFlags` 可以关掉以下环节：
- **character_lock（角色锁定）**：在消融里的含义是"生成故事线时不提供角色设定"，让模型自由创造角色。
- cast_reviewer（角色审查）
- graph_validator / graph_repairer（结构校验和修复）
- continuity_checker（连贯性检查）
- 参考图生图

关掉以后，对应的条件边直接跳过这一步。这样同一套代码就能跑出评估方案里的消融实验，以及 baseline (b)（单个提示词生成整个故事）。线上的 P1 功能（追问、审查循环）也用同一套开关控制。

---

## 10. 代码目录和分工

```
packages/engine/
├─ contracts/        brief.py characters.py plot.py graph.py scene.py visual.py review.py events.py
├─ llm/              router.py（模型路由） structured.py（结构化调用 + 重试） cost.py（成本回调）
├─ tools/            graph_rules.py（结构规则，纯代码） patch.py image.py moderation.py
├─ systems/
│  ├─ intent/        graph.py  nodes/（parser safety_gate composer；P1：gap_detector clarifier reviewer）  prompts/
│  ├─ characters/    graph.py  nodes/（cast_planner writer assembler avatar completer；P1：reviewer）  prompts/
│  ├─ story/
│  │  ├─ architecture.py   nodes/（context_builder plot_planner graph_builder validator repairer；P1：plot_reviewer）
│  │  ├─ production.py     nodes/（topo_planner scene_writer；P1：continuity_checker）
│  │  └─ mini_graphs.py    fill_node；P1：rewrite_nodes
│  ├─ visual/        graph.py  nodes/（select_dirty prompt_builder image_generator；P1：image_checker）
│  └─ insight/       P2：洞察 agent（数据总结、数据飞轮第三层）
└─ orchestrator/     runs.py（每种任务运行哪个图） state.py events.py（custom 事件 → Postgres → Redis Stream） flags.py
```

| 成员 | 负责 |
|---|---|
| Linhan Li | 先把 `contracts/` 定稿；事件格式；接口和任务的对应关系 |
| Yitong Guo | `systems/intent`、`systems/characters`、`systems/story` |
| Yuntian Bao | `systems/visual`、`tools/image.py`、`llm/` |
| Yijia Li | `orchestrator/events.py` 到 SSE 的链路（和前端联调） |
| Xin Zhou | 用 `flags.py` 在 `eval/` 里搭消融实验和 baseline |

**契约定下来以后，四个系统可以并行开发，也可以分别单独测试**：用固定的 StoryBrief 测角色系统，用固定的 StoryBrief + 角色测故事系统。
