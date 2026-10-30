<div align="center">

<picture>
  <source media="(prefers-color-scheme: light)" srcset="doc/design/v3/screens/hero-light.jpg">
  <img src="doc/design/v3/screens/hero-dark.jpg" alt="InPlay：每一幕，都由你决定" width="100%">
</picture>

# InPlay

**每一幕，都由你决定**

写下一句开场，AI 整理角色、搭出分支剧情、画出每一幕，几分钟变成一部可以玩的互动影像；<br>发布之后，每位玩家的选择都会实时回到作者的故事地图上。

![Next.js](https://img.shields.io/badge/Next.js-14-0b0d10?logo=nextdotjs)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-0b0d10?logo=fastapi)
![LangGraph](https://img.shields.io/badge/LangGraph-multi--agent-0b0d10)
![Postgres](https://img.shields.io/badge/Postgres-17-0b0d10?logo=postgresql)
![OpenRouter](https://img.shields.io/badge/OpenRouter-DeepSeek%20·%20Qwen%20Image-0b0d10)

课程项目 · IBA6316 / MDS5370 · Group 6

[项目介绍](#项目介绍) · [功能与玩法](#功能与玩法) · [界面预览](#界面预览) · [整体架构](#整体架构) · [Agent 架构](#agent-架构) · [技术栈](#技术栈) · [快速开始](#快速开始) · [文档](#文档)

</div>

---

## 项目介绍

AI 让图文内容变得廉价又雷同；互动内容更吸引人，但做一个分支剧情 H5 要策划加开发好几周。**InPlay 把"创作互动故事 → 让人来玩 → 看到每个选择的数据"放进同一个产品里。**

| 谁在用 | 做成什么 | 作者能看到什么 |
|---|---|---|
| 个人创作者 | 悬疑、恋爱、冒险等分支故事 | 玩家最爱走哪条线、在哪里离开 |
| 留学机构 | "出国第一周"式的情景故事 | 学生最容易在哪一步做错 |
| 企业培训 | 入职、合规、反诈的情景决策练习 | 完成率、关键情景下的选择 |
| 文旅 / 品牌 | 地标传说、品牌故事 | 玩家更认可哪个地点、哪种卖点 |

**几个关键数字**（真实模型实测，见 [评估](#生成效果)）：一个故事约 16 个场景、4–5 个结局；文字部分约 3.6 分钟、约 1 元；加上全部画面约 5–6 分钟、约 4 元。

---

## 功能与玩法

**创作：五步，从一句话到可以发布的故事**

| 步骤 | 你做什么 | AI 做什么 |
|---|---|---|
| 开场 | 在首页创作台写一句想法 | 理解题材、用途、基调，做内容安全检查 |
| Ⅰ 角色 | 改名字、性格、外貌，增删角色，确认后锁定 | 生成设定卡和 3–5 个角色，并画出头像 |
| Ⅱ 故事线 | 在地图上拖动、加节点、连选项、改对白 | 按幕生成分支故事地图，自动校验并修复结构，再并行写好每一幕 |
| Ⅲ 画面 | 挑出要重绘的场景 | 用角色头像作参考图，为每一幕画出风格统一的场景 |
| Ⅳ 发布 | 试玩、选封面、发布到社区或只用链接分享 | 发布前检查结构、内容和画面 |

**游玩**：不用登录就能玩社区故事和分享链接。全屏剧照、逐字对白，用数字键 1–4 做选择，走到不同结局。

**数据**：作者在故事地图上直接看到每条选择的占比（颜色）和人数（粗细）。数据看板里有故事流向、结局分布、流失位置和每日趋势。

**账号**：用户名 + 邮箱验证码 + 密码注册。每个人只能看到自己作品的后台，别人的作品一律当作不存在处理。

---

## 界面预览

> 下面是前端设计稿 v3（视觉语言"首映之夜 / 首映手册"）。可以直接打开 [`doc/design/v3/index.html`](doc/design/v3/index.html) 查看，规范写在 [界面设计](doc/InPlay_界面设计.md) 里。图中数字是示例数据。

**首页**：品牌首屏 → 本周精选 → 创作台 → 社区故事

| 深色 · 首映之夜 | 浅色 · 首映手册 |
|:---:|:---:|
| <img src="doc/design/v3/screens/Main.jpg" alt="首页 深色"> | <img src="doc/design/v3/screens/MainLight.jpg" alt="首页 浅色"> |

**数据看板 · 单个作品**：作品横幅、片尾字幕式数字、故事流向图、结局图鉴、洞察与趋势

| 深色 | 浅色 |
|:---:|:---:|
| <img src="doc/design/v3/screens/Board.jpg" alt="单个作品看板 深色"> | <img src="doc/design/v3/screens/BoardLight.jpg" alt="单个作品看板 浅色"> |

**数据看板 · 全部作品**

| 深色 | 浅色 |
|:---:|:---:|
| <img src="doc/design/v3/screens/Works.jpg" alt="全部作品 深色"> | <img src="doc/design/v3/screens/WorksLight.jpg" alt="全部作品 浅色"> |

**故事工坊 · 故事地图**：按幕分栏、选中后展开选项去向、悬停预览、结构提示

| 深色 | 浅色 |
|:---:|:---:|
| <img src="doc/design/v3/screens/Map.jpg" alt="故事地图 深色"> | <img src="doc/design/v3/screens/MapLight.jpg" alt="故事地图 浅色"> |

**游玩 · 结局画面**：你的路线、结局图鉴、回到上一个分岔点（游玩画面始终深色）

<img src="doc/design/v3/screens/Ending.jpg" alt="结局画面" width="100%">

---

## 整体架构

<p align="center"><img src="doc/diagrams/system-architecture.png" alt="InPlay system architecture" width="88%"></p>

**System Architecture.** InPlay runs as four local processes started by one command (`pnpm dev`), plus two hosted services.

- **Web (Next.js 14)** renders the Lobby, Studio, Player and Dashboard. It proxies `/api/*` to the backend, receives live progress over SSE, and reports play events. It holds no secrets and never talks to the database directly.
- **API (FastAPI)** owns authentication (httpOnly session cookie), every read and write, server-side graph-rule validation, version snapshots, event ingestion and analytics. It never calls a model except for publish-time moderation.
- **Workers (arq, two queues)** run the LangGraph engine. `bulk` handles whole-stage jobs (`intent_characters`, `storyline`, `visual`); `fast` handles single-item jobs (one avatar, one scene, one redraw) so small edits never wait behind a long generation.
- **Redis** carries job queues, the event streams behind SSE, and locks. It stores nothing that must survive.
- **Supabase Postgres** is the single source of truth, including images stored as WebP bytes. Every write goes to Postgres first and to Redis second, so losing Redis only interrupts in-flight progress updates.
- **OpenRouter** provides every model behind one key: DeepSeek v4 for text, Qwen Image 2.1 for images.

The engine (`inplay_engine`) depends only on port interfaces (`StoryStore`, `AssetStore`, `EventSink`). The API and workers inject Postgres implementations; tests and the evaluation harness inject in-memory ones. One set of Pydantic contracts is shared by the engine, the API and the frontend (exported to TypeScript).

---

## Agent 架构

<sub>Legend: <b>gold</b> = LLM node · <b>teal</b> = deterministic code / rules · <b>green</b> = image model · <b>red hexagon</b> = human checkpoint · <b>dashed grey</b> = planned (P1)</sub>

### Pipeline overview

<p align="center"><img src="doc/diagrams/agent-pipeline.png" alt="Agent pipeline overview" width="70%"></p>

Four LangGraph sub-systems run as three background jobs. **The author confirms between stages**, so a person is always in the loop and can leave and come back days later. Each run reads the latest artifacts from Postgres when it starts and writes back when it ends. Nothing sits suspended in memory.

- **Systems talk through artifacts, not messages.** Each one produces a versioned Pydantic artifact (StoryBrief → cast → story map → images) stored in Postgres; downstream systems only read it.
- **Inside a system, agents share a typed graph state.** Write → review → revise loops are conditional edges with hard round limits.
- **Small edits use the fast queue.** Filling one field, writing one scene or redrawing one image never re-runs a whole system.

### ① Intent System

<p align="center"><img src="doc/diagrams/intent-system.png" alt="Intent System" width="62%"></p>

Turns a one-line idea into a **StoryBrief**. `intent_parser` extracts genre, purpose, tone, must-include and must-avoid items, with a confidence score for each. `safety_gate` combines keyword rules with a moderation model and rejects disallowed topics with a reason. `brief_composer` (strong model) writes the full brief: title candidates, logline, cast hints, target shape and art style, filling gaps with sensible defaults. Planned (P1): a `clarifier` that asks at most two questions, each with a default answer, when key fields are uncertain, and a `brief_reviewer` that checks nothing was lost.

### ② Character System

<p align="center"><img src="doc/diagrams/character-system.png" alt="Character System" width="56%"></p>

Builds a cast of **3–5 characters** with portraits. `cast_planner` decides the role slots and which slot covers which must-include. `character_writer` runs once per slot **in parallel** (LangGraph `Send`). `cast_assembler` merges the cast, builds the relationship graph and streams each card to the Studio. `avatar_generator` paints every portrait in parallel with a fixed seed. After the run, the author's edits go through plain API calls. Small fast-queue jobs fill empty fields (never overwriting what the author wrote) or redraw one portrait. Confirming the cast fires a database trigger that **locks the characters** and enqueues the storyline job.

### ③ Story System

<p align="center"><img src="doc/diagrams/story-system.png" alt="Story System" width="88%"></p>

Two sub-graphs run in one job.

**Storyline Architecture** builds the skeleton. `plot_planner` (strong model) lays out the conflict, acts, branch / merge plan, endings and a depth cap per act. `graph_builder` then emits the map **one act at a time**, so the author watches it unfold. A purely deterministic `graph_validator` (the same rules as the frontend) enforces a DAG, one start, 2–4 choices per scene, at least two endings, and full reachability. Errors get one round of LLM `graph_repairer` (a minimal patch, never a rewrite), then deterministic mechanical repair as a last resort.

**Scene Production** writes the content. `dag_writer` starts a scene **as soon as all of its predecessors are written**, so many `scene_writer` calls run in parallel while each scene still sees what actually happened before it: narration, dialogue spoken only by locked characters, choice texts and a visual brief.

### ④ Visual System

<p align="center"><img src="doc/diagrams/visual-system.png" alt="Visual System" width="40%"></p>

Paints one image per scene. `select_dirty_nodes` picks only scenes whose image is stale: new scenes, or scenes whose description, cast or visual brief changed. Edits to titles, dialogue or choice text don't trigger a redraw. `prompt_builder` turns the visual brief into an image prompt and looks up the on-screen characters. `image_generator` calls Qwen Image with the story's art style, **up to four character portraits as references** and a fixed seed, which keeps faces consistent across scenes. Planned (P1): a vision-model `image_checker` that redraws once if a face drifts from its portrait.

**Cost control:** model routing uses three tiers (strong / mid / cheap), every loop has a hard round limit, and each call is logged to a cost ledger. A full story costs about ¥4, within the ¥5 target.

---

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | Next.js 14（App Router）· React 18 · TypeScript · Tailwind CSS · Radix UI · Framer Motion |
| 故事地图 / 图表 | React Flow 12 + dagre 自动布局 · ECharts 5 |
| 前端数据 | TanStack Query 5 · Zustand · fetch-event-source（SSE） |
| 后端 | Python 3.12 · FastAPI · Pydantic 2 · asyncpg（直接写 SQL）· Pillow |
| 任务与推送 | arq（bulk / fast 两个队列）· Redis（任务队列 + Streams 事件流） |
| 生成引擎 | LangGraph · OpenAI SDK（指向 OpenRouter）· Jinja2 提示词模板 |
| 模型 | 文字 `deepseek/deepseek-v4-pro`（关闭思考）· 审核 `deepseek-v4-flash` · 生图 `qwen/qwen-image-2.1-turbo` |
| 数据库 | Supabase Postgres 17（只当数据库用，RLS 全开）· 自写迁移脚本 |
| 工程 | pnpm workspace + uv workspace · Vitest · pytest · ruff · Docker（Redis、测试库） |

---

## 快速开始

**1. 准备软件**

| 软件 | 版本 |
|---|---|
| Node.js / pnpm | 20+ / 9+（`npm i -g pnpm`） |
| Python / uv | 3.12 / 最新（`pip install uv`） |
| Docker Desktop | 运行中（用来跑 Redis） |

**2. 配置 `.env`**：复制 `.env.example` 为 `.env`，填一个 Supabase 项目（只用数据库）、一个 OpenRouter Key、一个 Redis 密码，详见 [配置指南](doc/InPlay_配置指南.md)。然后检查：

```bash
pnpm check-env --online
```

**3. 安装并初始化**（会安装依赖、执行数据库迁移、导入示范故事）

```bash
pnpm bootstrap
```

**4. 启动**：一条命令拉起 Redis、API、两个 worker 和前端。看到 `api ready` 后打开 <http://localhost:3000>，按 Ctrl+C 全部停止。

```bash
pnpm dev
```

不想花模型费用、只看界面和流程时，用假模型启动（所有生成瞬间完成）：

```bash
pnpm dev --fake
```

> 第一次打开页面时 Next.js 要编译 10–20 秒。注册时如果没有配置邮件服务，验证码会自动填入，也会打印在后端日志里。

<details>
<summary><b>常用命令</b></summary>

| 命令 | 作用 |
|---|---|
| `pnpm test` | 全部测试：引擎、前端、API 集成（本机临时 Postgres） |
| `pnpm test:api` | 只跑 API 集成测试：账号、权限隔离、数据库约束 |
| `uv run python scripts/smoke_api.py` | 后端端到端冒烟测试（配合 `pnpm dev --fake`） |
| `pnpm db:migrate` / `pnpm db:seed` | 执行迁移 / 导入示范故事 |
| `uv run python eval/run_generation.py --config full` | 生成质量评估（20 个想法；`--fake` 不花钱） |
| `pnpm schema` | 改了 Python 契约后重新导出 JSON Schema 和 TS 类型 |

</details>

<details>
<summary><b>常见问题</b></summary>

- **`pnpm dev` 提示 Docker 没运行**：先启动 Docker Desktop。
- **生成全部失败，日志是 `403 Key limit exceeded`**：OpenRouter Key 额度用完了；`pnpm check-env --online` 会显示剩余额度。
- **`EMAXCONNSESSION max clients reached`**：Supabase 连接名额被占满。API 会自动退回 transaction pooler；尽量用 Ctrl+C 正常停止。
- **页面提示"请用电脑浏览器打开"**：窗口宽度小于 1024，把窗口拉宽。
- **`pnpm test:api` 卡在拉镜像**：在 `.env` 里设 `TESTDB_IMAGE=docker.m.daocloud.io/library/postgres:17-alpine`。

</details>

---

## 项目结构

```
apps/web               Next.js 前端
apps/api               FastAPI 接口 + arq worker
packages/engine        生成引擎 inplay_engine（LangGraph 多 agent）
packages/story-schema  契约导出的 JSON Schema、TS 类型、图规则共享用例
db/                    SQL 迁移 · 示范故事
eval/                  评估：测试想法、baseline、消融配置、报告
doc/                   设计文档 · doc/design/v3 前端设计稿
infra/  scripts/       docker-compose · dev / bootstrap / seed 等脚本
```

## 生成效果

评估 v2（15 个想法，报告在 `eval/reports/20261030-051435-full/`）：

| 指标 | 结果 |
|---|---|
| 生成成功 / 最终结构正确 | 15 / 15 · 15 / 15 |
| 违规想法拦截 · 误拒 | 1 / 1 · 0 |
| 平均规模 | 16 个场景 · 4.7 个结局 |
| 文字部分耗时 · 成本 | 平均 219 秒 · 约 1.15 元 |
| 还没达标 | 最长路线 8–11 步（目标 ≤ 7）；想法要求的落实率约 76%（目标 90%） |

场景图用角色头像作参考图，主角在不同场景中的长相和衣着保持一致。

---

## 文档

| 文档 | 内容 |
|---|---|
| [项目思路](doc/InPlay_项目思路.md) | 产品定义、应用场景、商业模式、竞争格局 |
| [MVP 方案](doc/InPlay_MVP方案.md) | MVP 范围、功能、接口 |
| [Agent 架构](doc/InPlay_Agent架构方案.md) | 四个子系统、契约、模型路由、消融开关 |
| [工程架构](doc/InPlay_工程架构设计.md) | 进程、目录、接口、测试、验收标准、账号与权限 |
| [数据库设计](doc/InPlay_数据库设计.md) | 表结构、约束、统计口径 |
| [界面设计](doc/InPlay_界面设计.md) | 视觉规范（深色 / 浅色）、四个界面的布局和交互 |
| [前端设计方案 v3](doc/InPlay_前端设计方案_v3.md) · [设计稿](doc/design/v3/) | v3 设计过程和导出的设计稿 |
| [配置指南](doc/InPlay_配置指南.md) · [验收对照](doc/InPlay_MVP验收对照.md) | 环境配置 · 逐条验收结果 |

<div align="center"><sub>故事由 AI 辅助生成 · 玩家的选择会被匿名记录，用于帮助作者改进故事</sub></div>
