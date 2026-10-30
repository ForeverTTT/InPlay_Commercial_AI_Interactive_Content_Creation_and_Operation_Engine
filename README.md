# InPlay

从一句话开始，生成一个可以选择的互动故事：AI 帮你整理设定、设计角色、搭出带分支的故事地图、写好每个场景、画出每张画面；发布后别人可以游玩，你在地图上实时看到每个选择被选了多少次。

课程项目（IBA6316 / MDS5370，Group 6）的 MVP。设计文档在 [`doc/`](doc/)：
[项目思路](doc/InPlay_项目思路.md) · [MVP 方案](doc/InPlay_MVP方案.md) · [Agent 架构](doc/InPlay_Agent架构方案.md) · [界面设计](doc/InPlay_界面设计.md) · [数据库设计](doc/InPlay_数据库设计.md) · [工程架构](doc/InPlay_工程架构设计.md) · [配置指南](doc/InPlay_配置指南.md)

只做电脑网页端（1280 宽以上），只在本地运行。**没登录也能玩**社区和分享链接里的故事；**创作和看数据要注册登录**（用户名 + 邮箱验证码 + 密码），每个用户只能看到自己作品的后台。

---

## 快速开始

### 1. 准备软件（一次）

| 软件 | 版本 | 检查 |
|---|---|---|
| Node.js | 20 以上 | `node -v` |
| pnpm | 9 以上（`npm i -g pnpm`） | `pnpm -v` |
| Python | 3.12 | `python --version` |
| uv | 最新（`pip install uv`） | `uv --version` |
| Docker Desktop | 运行中（用来跑 Redis） | `docker info` |

### 2. 准备 `.env`（一次）

把组里共享的 `.env` 放到项目根目录（和本文件同级）。没有的话复制 `.env.example` 为 `.env`，按 [配置指南](doc/InPlay_配置指南.md) 填写：一个 Supabase 项目（只用它的 Postgres 数据库）、一个 OpenRouter Key、一个 Redis 密码。

检查配置：

```bash
pnpm check-env --online
```

### 3. 安装和初始化（一次）

```bash
pnpm bootstrap
```

依次执行：检查 `.env` → `uv sync` → `pnpm install` → 数据库迁移 → 导入示范故事（`db/seed/`，不调用模型）。

### 4. 启动

```bash
pnpm dev
```

一条命令启动 Redis（Docker）、后端 API（:8000）、两个生成 worker 和前端（:3000）。看到 `api ready` 后用 **Chrome / Edge 电脑浏览器** 打开 <http://localhost:3000>。按 Ctrl+C 全部停止。

不想花模型费用、或者只想看界面和流程时，用假模型启动（所有生成瞬间完成，内容是固定的示范文字和渐变色图片）：

```bash
pnpm dev --fake
```

> 第一次打开页面时 Next.js 要编译 10–20 秒；数据库在东京，第一次连接也要几秒。之后就快了。

---

## 怎么玩

1. **大厅**：在"每个故事，都从一句话开始"下面的金色底线上写一句想法，按 Enter。下面的社区故事墙可以直接点进去游玩。
2. **故事工坊**
   - **Ⅰ 角色**：设定卡和 3–5 个角色一张张出现。点卡片可以改名字、性格、外貌，"续写简介""重绘头像"；可以加新角色。全部头像画好后点"确认角色"。
   - **Ⅱ 故事线**：地图一幕一幕展开。拖动节点、双击空白处加节点、从节点右侧的小方块拖到另一个节点加选项、选中后按 Delete 删除、Ctrl+Z / Ctrl+Shift+Z 撤销重做。点节点在右侧抽屉里改场景描述、对白、选项，或"续写这一段"。底部校验条列出结构问题，点"定位"跳过去。没有问题后点"确认故事线"。
   - **Ⅲ 画面**：每个节点的画面逐张显影。改过场景描述的节点会标"待重绘"，点"重绘 N 个节点"。
   - **Ⅳ 试玩与发布**：顶栏"试玩"随时从起点试玩（不记录数据）；"发布"选封面、写简介、通过检查后发布，拿到分享链接。
   - 发布后顶栏切到 **数据**：地图上边的颜色 = 选择占比，粗细 = 人数，光点密度随人数变化；前 3 条热门路线用金色虚线标出。每 3 秒刷新。
3. **游玩**：点击或空格读下一句，数字键 1–4 做选择，Esc 打开菜单。用另一个浏览器（或无痕窗口，相当于另一个玩家）打开分享链接玩一局，作者的数据视图几秒内就会变化。
4. **数据看板**（顶栏"数据看板"）：全部作品、我的游玩；单个作品的概览、边流量、节点三张表，和右上角联动的小地图。

右上角"注册 / 登录"。注册时点"发送验证码"：没配置邮件服务时（`EMAIL_PROVIDER=console`，默认）验证码会自动填入，也会打印在后端日志里；配置了 SMTP 后才会真正发到邮箱（见配置指南第 6 节）。登录后右上角方形头像打开"我的"侧栏：修改昵称、我的作品（草稿 / 已发布）、玩过的故事、退出登录。作品属于账号，换浏览器登录同一个账号就能看到。

---

## 常用命令

| 命令 | 作用 |
|---|---|
| `pnpm dev` / `pnpm dev --fake` | 启动全部（真实模型 / 假模型） |
| `pnpm check-env --online` | 检查 `.env` 是否填全、数据库 / OpenRouter / Redis 能否连通 |
| `pnpm db:migrate` | 执行 `db/migrations/` 里还没执行过的迁移 |
| `pnpm db:seed` | 导入 `db/seed/` 的示范故事并发布（已存在的跳过） |
| `uv run python scripts/seed.py generate` | 用真实模型重新生成示范故事并导出到 `db/seed/`（需要 `pnpm dev` 在运行；会产生费用） |
| `uv run python scripts/smoke_api.py` | 后端端到端冒烟测试（建议配合 `pnpm dev --fake`） |
| `pnpm test` | 全部测试：引擎单元测试、前端单元测试、API 集成测试（会启动本机临时 Postgres） |
| `pnpm test:api` | 只跑 API 集成测试（账号、权限隔离、数据库约束；用本机 Docker 里的临时 Postgres 17，不碰线上数据库） |
| `uv run python eval/run_generation.py [--config full\|baseline_b\|no_graph_validator\|no_character_lock\|no_reference_images] [--limit N] [--fake] [--images]` | 评估：20 个想法的结构正确率、规模命中率、成本、耗时；报告在 `eval/reports/` |
| `pnpm schema` | 改了 Python 契约后重新导出 JSON Schema 和 TS 类型 |

---

## 项目结构

```
apps/web               Next.js 前端（大厅、故事工坊、游玩、数据看板）
apps/api               FastAPI 接口 + arq worker（app/workers）
packages/engine        生成引擎 inplay_engine（LangGraph 多 agent：意图 → 角色 → 故事线 → 内容 → 画面）
packages/story-schema  从 Python 契约导出的 JSON Schema、TS 类型、图规则共享测试用例
db/migrations          SQL 迁移；db/seed 示范故事
eval/                  评估：测试想法、baseline (b)、消融配置、指标
infra/                 docker-compose（Redis）
scripts/               dev / bootstrap / check-env / migrate / seed / smoke_api
```

## 实测的生成效果（真实模型）

- 模型：文字 `deepseek/deepseek-v4-pro`（关闭思考模式）、审核 `deepseek-v4-flash`、生图 `qwen/qwen-image-2.1-turbo`，全部经 OpenRouter。
- 评估 v2（15 个想法，`eval/reports/20261030-051435-full/summary.md`）：平均 16 个节点、4.7 个结局，全部通过结构校验；文字部分平均 219 秒（189–272 秒）、约 1.15 元。
- 加上画面（约 20 张图：4–5 个头像 + 每个节点一张场景图，并行约 2 分钟、约 2.9 元）：一个故事约 5–6 分钟、约 4 元。服务商偶尔会卡住，单次调用超过 120 秒自动重试。每一步在界面上都是流式显示的。
- 还没达标：最长路线 8–11 步（目标 ≤ 7）；想法里的具体要求落实率约 76%。
- 角色一致性：场景图用角色头像作参考图（最多 4 张），示范故事里主角在不同场景中的长相、发型、衣着和头像一致。
- 结构：生成后自动校验和修复（一次 LLM 修补 + 机械修复），示范故事都通过发布前检查。

## 常见问题

- **页面显示"请用电脑浏览器打开"**：窗口宽度小于 1024，拉宽窗口。
- **`pnpm dev` 提示 Docker 没有运行**：先启动 Docker Desktop。
- **`EMAXCONNSESSION max clients reached`**：Supabase session pooler 每个项目最多 15 个客户端。只有 API 用它（5 个），worker 和脚本走 transaction pooler；满了时 API 会自动退回 transaction pooler（日志里有警告，页面会慢一些）。被强制结束的进程留下的名额要过一段时间才释放；一直不释放就在 Supabase 控制台重启项目。尽量用 Ctrl+C 停止 `pnpm dev`。
- **生成很慢或失败**：真实模型下，角色约 1 分钟、故事线 + 内容约 2–3 分钟、画面约 1 分钟（并行生成）。失败的节点会变成 ember 色，抽屉里"再试一次"。用 `pnpm dev --fake` 可以排除是不是模型的问题。
- **看不到自己之前的作品**：确认登录的是同一个账号。旧版本（没有登录时）在这个浏览器里创作的作品，会在这个浏览器里注册新账号时自动归到新账号下。
- **收不到验证码**：默认 `EMAIL_PROVIDER=console` 不发邮件（注册页自动填入，或看后端日志里的"验证码没有真正发出"）。要真正发邮件，按配置指南第 6 节填 SMTP 授权码，并检查垃圾邮件箱。
- **生成全部失败，日志里是 `403 Key limit exceeded`**：OpenRouter key 的额度用完了（不会自动重置）。在 OpenRouter 后台提高这个 key 的额度或换一个 key。`pnpm check-env --online` 会显示剩余额度。
- **`pnpm test:api` 卡在拉镜像**：Docker Hub 连不上时在 `.env` 里设 `TESTDB_IMAGE=docker.m.daocloud.io/library/postgres:17-alpine`。
