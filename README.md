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
![OpenAI](https://img.shields.io/badge/OpenAI-GPT--5.5%20·%20GPT--4.1%20·%20gpt--image-0b0d10)
![OpenRouter](https://img.shields.io/badge/OpenRouter-DeepSeek%20·%20Qwen%20Image-0b0d10)

课程项目 · IBA6316 / MDS5370 · Group 6

[项目介绍](#项目介绍) · [快速开始](#快速开始) · [项目结构](#项目结构) · [功能与玩法](#功能与玩法) · [界面预览](#界面预览) · [整体架构](#整体架构) · [Agent 架构](#agent-架构) · [技术栈](#技术栈) · [文档](#文档)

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

## 快速开始

按顺序做完下面 8 步就能在本机跑起来，第一次大约需要 30–60 分钟，大部分时间在下载。每一步最后都有一条**验证命令**，结果和说明一致再进行下一步。

- 以 **Windows 10 / 11** 为主，**macOS** 的不同之处单独标出。
- 电脑至少 8 GB 内存、10 GB 空闲磁盘。
- 默认用**真实模型**（OpenAI）。还没有 Key 时可以先用**假模型**启动（`--fake`）：不花钱，所有生成瞬间完成，能完整走一遍创作、游玩和看板。

> 下文的"终端"：Windows 用 **PowerShell**（开始菜单搜索 PowerShell），macOS 用 **终端（Terminal）**。**每装完一个软件，都要关掉终端再重新打开**，新装的命令才会生效。

### 第 1 步：安装 Git

- **Windows**：打开 <https://git-scm.com/download/win>，下载 64-bit 安装包，一路点 Next，保持默认选项。
- **macOS**：在终端运行 `xcode-select --install`，在弹窗里点"安装"。

验证（显示 `git version 2.x` 即可）：

```bash
git --version
```

### 第 2 步：安装 Node.js 22 和 pnpm

1. 打开 <https://nodejs.org>，下载 **22.x LTS** 的安装包（Windows 是 `.msi`，macOS 是 `.pkg`），一路默认安装。安装界面里"自动安装必要工具（Chocolatey）"那一项**不用勾选**。
2. 重新打开终端，验证（显示 `v22.` 开头即可）：

   ```bash
   node -v
   ```

3. 安装 pnpm。项目锁定了 pnpm 版本，请装这一版：

   ```bash
   npm install -g pnpm@12.16.1
   ```

4. 验证（显示 `12.16.1`）：

   ```bash
   pnpm -v
   ```

   Windows 如果报错"**因为在此系统上禁止运行脚本**"，在 PowerShell 里运行下面这条，提示时输入 `Y` 回车，然后重新打开 PowerShell 再验证：

   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   ```

### 第 3 步：安装 uv 和 Python 3.12

后端用 [uv](https://docs.astral.sh/uv/) 管理 Python。**不需要自己去 python.org 装 Python**，uv 会下载项目要用的 3.12。

1. 安装 uv：
   - **Windows**（PowerShell）：

     ```powershell
     powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
     ```

   - **macOS**：

     ```bash
     curl -LsSf https://astral.sh/uv/install.sh | sh
     ```

2. 重新打开终端，安装 Python 3.12：

   ```bash
   uv python install 3.12
   ```

3. 验证（第一行显示 `uv 0.` 开头的版本号，第二行打印出一个 Python 3.12 的路径）：

   ```bash
   uv --version
   ```

   ```bash
   uv python find 3.12
   ```

### 第 4 步：安装 Docker Desktop

本地开发用 Docker 跑 Redis（任务队列），跑测试时还会用它起一个临时数据库。

**Windows**
1. 在开始菜单右键 PowerShell →"**以管理员身份运行**"，执行下面这条，完成后**重启电脑**（已经装过 WSL 的会提示已安装，直接下一步）：

   ```powershell
   wsl --install
   ```

2. 打开 <https://www.docker.com/products/docker-desktop/>，下载 Windows 版并安装。安装时勾选 **Use WSL 2 instead of Hyper-V**，装完按提示注销或重启。
3. 打开 Docker Desktop，接受协议。登录页可以点 **Skip** 跳过，不需要注册。等左下角显示 **Engine running**（绿色）。

**macOS**：在同一页面按芯片下载（Apple 芯片选 Apple Silicon，老款选 Intel），把 Docker 拖进"应用程序"，打开后等到 **Engine running**。

验证（不报错、输出一长串信息即可），然后提前下载 Redis 镜像：

```bash
docker info
```

```bash
docker pull redis:7-alpine
```

> **以后每次开发前，都要先打开 Docker Desktop**，等它显示 Engine running 后再启动项目。

### 第 5 步：下载代码

在终端进入你想放项目的文件夹（例如桌面），然后克隆代码并进入项目目录：

```bash
git clone https://github.com/ForeverTTT/InPlay_Commercial_AI_Interactive_Content_Creation_and_Operation_Engine.git inplay
```

```bash
cd inplay
```

- 如果提示没有权限：仓库是私有的，先请仓库所有者在 GitHub 上把你的账号加为协作者。
- **后面所有命令都在这个项目根目录（`inplay`）里运行。**

### 第 6 步：配置 `.env`

1. 复制配置模板。
   - **Windows**：

     ```powershell
     Copy-Item .env.example .env
     ```

   - **macOS**：

     ```bash
     cp .env.example .env
     ```

2. 用任意文本编辑器（VS Code、记事本都可以）打开项目根目录下的 `.env`，只需要改下面三处，其他保持默认。

   **① 数据库（二选一）**
   - **小组成员**：向项目负责人要 `DATABASE_URL` 和 `DATABASE_URL_DIRECT` 这两行，原样替换掉 `.env` 里的这两行。全组共用一个 Supabase 数据库。
   - **自己建一个**：
     1. 在 <https://supabase.com> 注册，点 **New project**。
        - 区域选 **Northeast Asia (Tokyo)**。
        - 设置一个**只含字母和数字**的数据库密码并记下来（有特殊字符就要做 URL 转义）。
     2. 项目创建好后，点项目页顶部的 **Connect**：
        - 复制 **Transaction pooler**（端口 `6543`）的连接串，填到 `DATABASE_URL=` 后面；
        - 复制 **Session pooler**（端口 `5432`）的连接串，填到 `DATABASE_URL_DIRECT=` 后面；
        - 两个连接串里的 `[YOUR-PASSWORD]` 都换成你的数据库密码。
     3. **不要用 Direct connection**（`db.xxx.supabase.co`），很多网络连不上。

   **② Redis 密码**：自己编一串**字母和数字**（例如 `inplay2026abc`），两处填同一个：

   ```env
   REDIS_PASSWORD=inplay2026abc
   REDIS_URL=redis://:inplay2026abc@localhost:6379/0
   ```

   **③ 模型 Key（用 `--fake` 时可以先不填）**：`LLM_BACKEND` 选服务商，默认 `openai`，改成 `openrouter` 就整体切换（见 [模型切换方案](doc/InPlay_模型切换方案.md)）。
   - **OpenAI（默认）**：在 <https://platform.openai.com> 的 API keys 页面创建 Key，把 `sk-proj-` 开头的 Key 填到 `OPENAI_API_KEY=` 后面，并在 Billing 页面充值。生图需要在后台完成组织验证。一个完整故事约 1 美元。
   - **OpenRouter（可选）**：在 <https://openrouter.ai> 的 **Keys** 页面创建 Key，填到 `OPENROUTER_API_KEY=` 后面，在 **Credits** 页面充值。一个完整故事约 0.6 美元。

3. 保存 `.env`，然后检查（显示 `✓ .env 已填全` 即可；有问题会逐条说明哪一项没填对）：

   ```bash
   pnpm check-env
   ```

   还没有模型 Key 时用 `pnpm check-env --fake`，它不检查 Key。

> `.env` 里是数据库密码和 Key，**不要发到群里或提交到 Git**。它已经在 `.gitignore` 里了。

### 第 7 步：一键安装

```bash
pnpm bootstrap
```

这条命令会依次完成：
- 安装 Python 依赖；
- 安装前端依赖；
- 创建数据库表；
- 导入示范故事（已经存在的会跳过，重复运行没关系）。

需要 3–10 分钟，最后显示 **`✓ 准备完成`** 就是成功了。

### 第 8 步：启动并打开网页

先确认 Docker Desktop 显示 Engine running，然后启动（默认用真实模型，服务商由 `.env` 里的 `LLM_BACKEND` 决定，默认 OpenAI）：

```bash
pnpm dev
```

1. 它先检查 `.env`，再只读地校验当前服务商的 Key（不花钱）。终端会显示：
   - `模型服务商：openai`，和 `OpenAI Key 有效（额度请在 OpenAI 后台 Billing 页面查看）`；
   - `（真实模型：会产生 OpenAI 费用）`。

   如果显示 `⚠ OpenAI Key 校验失败`：检查 `.env` 里的 `OPENAI_API_KEY`。网页照样能打开、浏览和游玩，只是生成会失败。
2. 然后依次拉起 Redis（Docker 容器）、后端 API（8000 端口）、两个后台 worker（bulk 跑整段生成，fast 跑单个头像、场景、重绘）和前端（3000 端口）。
3. 等终端里出现 **`[web] ✓ Ready in ...`** 和 **`[api] ... Application startup complete.`** 两行。API 日志里的 `api ready (LLM=real via openai, image=openai)` 表示文字和生图都在用 OpenAI。
4. 用浏览器打开 <http://localhost:3000>。第一次打开页面要编译 10–20 秒，稍等即可。
5. 点右上角"注册"：用户名、任意格式正确的邮箱、密码（8 位以上，包含字母和数字）。验证码会**自动填入**，不用真的收邮件。
6. 在首页"开场"写一句想法，就能走一遍 角色 → 文字版故事 → 故事线 → 画面 → 发布，再去游玩和看数据。
7. 停止：在终端按 **Ctrl + C**，全部进程会一起停掉。

> **费用**：真实模型每生成一个完整故事约 1 美元（OpenAI，文字约 0.4–0.5，图片约 0.5–0.6）；只重写一个场景或重画一张图只花几分钱。额度用完时任务会立刻停下，提示"模型额度用完了"。各调用点用的模型和价格见 [模型切换方案](doc/InPlay_模型切换方案.md)。

**还没有 Key、或者只想看界面不想花钱**：用假模型（示例模式）启动。生成的是固定的样例内容，瞬间完成，工坊页顶部会显示"示例模式"：

```bash
pnpm dev --fake
```

**以后再启动**：先打开 Docker Desktop → 终端进入项目目录 → 运行 `pnpm dev`。如果用 `git pull` 拉了新代码，先重新运行一次 `pnpm bootstrap`（会补装依赖、执行新的数据库迁移）。

**切换到 OpenRouter**：把 `.env` 里的 `LLM_BACKEND=openai` 改成 `openrouter`（并填好 `OPENROUTER_API_KEY`），重启 `pnpm dev`。文字和生图会一起切过去。

<details>
<summary><b>常用命令</b></summary>

| 命令 | 作用 |
|---|---|
| `pnpm check-env --online` | 检查 `.env`，并测试数据库、Redis、模型服务商的 Key 能不能用（Redis 要在 `pnpm dev` 运行时才能连上） |
| `pnpm test` | 全部测试：引擎、前端、API 集成（本机临时 Postgres） |
| `pnpm test:api` | 只跑 API 集成测试：账号、权限隔离、数据库约束 |
| `uv run python scripts/smoke_api.py` | 后端端到端冒烟测试（配合 `pnpm dev --fake`） |
| `pnpm db:migrate` / `pnpm db:seed` | 执行迁移 / 导入示范故事 |
| `uv run python eval/run_generation.py --config full` | 生成质量评估（20 个想法；`--fake` 不花钱） |
| `pnpm schema` | 改了 Python 契约后重新导出 JSON Schema 和 TS 类型 |

</details>

<details>
<summary><b>常见问题</b></summary>

- **提示"无法识别 node / pnpm / uv / docker"**：软件装完没有重新打开终端，或安装时没加进 PATH。关掉所有终端窗口重新打开；还不行就重启电脑。
- **PowerShell 提示"禁止运行脚本"**：见第 2 步，执行 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`。
- **`pnpm dev` 提示 Docker 没运行**：先打开 Docker Desktop，等到 Engine running。
- **Docker Desktop 启动报 WSL 相关错误**：用管理员 PowerShell 运行 `wsl --update`，然后重启电脑。
- **`docker pull` 很慢或失败**：Docker Desktop → Settings → Docker Engine，在 JSON 里加上 `"registry-mirrors": ["https://docker.m.daocloud.io"]`，点 Apply & restart 后重试。
- **`pnpm install` 很慢**：可以先切换国内源 `pnpm config set registry https://registry.npmmirror.com`。
- **`pnpm test:api` 卡在拉镜像**：在 `.env` 里设 `TESTDB_IMAGE=docker.m.daocloud.io/library/postgres:17-alpine`。
- **端口被占用（3000 / 8000 / 6379）**：关掉占用端口的程序（例如另一个还在运行的 `pnpm dev`）后再启动。
- **连不上数据库**：确认用的是 pooler 连接串（主机名含 `pooler.supabase.com`），并且密码替换正确。Supabase 免费项目一段时间没人访问会暂停，登录 Supabase 后台点 Restore 恢复。
- **`EMAXCONNSESSION max clients reached`**：Supabase 连接名额被占满。API 会自动退回 transaction pooler；尽量用 Ctrl + C 正常停止。
- **生成提示"模型额度用完了"**：OpenAI（`429 insufficient_quota`）或 OpenRouter（`403 Key limit exceeded`）的额度用完了，到对应后台充值；OpenRouter 的剩余额度可以用 `pnpm check-env --online` 查看。
- **页面提示"请用电脑浏览器打开"**：窗口宽度小于 1024，把窗口拉宽。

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

InPlay 由一条命令（`pnpm dev`）在本机拉起四个进程，另外用到两个云服务。

- **前端（Next.js 14）**：大厅、故事工坊、游玩、数据看板四个界面。`/api/*` 转发给后端；通过 SSE 实时接收生成进度；上报游玩埋点。前端不持有任何密钥，也不直接连数据库。
- **API（FastAPI）**：负责登录（httpOnly 会话 cookie）、所有读写、服务端图规则校验、发布版本快照、埋点入库和数据统计。除了发布时的内容审核，API 不调用任何模型。
- **Worker（arq，两个队列）**：运行 LangGraph 生成引擎。`bulk` 队列跑整段任务（`intent_characters`、`storyline`、`visual`）；`fast` 队列跑单项任务（一个头像、一个场景、一次重绘），小修改不用排在长任务后面。
- **Redis**：任务队列、SSE 背后的事件流和锁。不存任何必须保留的数据。
- **Supabase Postgres**：唯一的数据来源，图片也以 WebP 字节存在库里。所有写入先写 Postgres、再写 Redis，所以 Redis 丢了只会中断正在推送的进度。
- **模型服务商**：`LLM_BACKEND` 选择，默认 OpenAI（文字 GPT-5.5 / GPT-4.1 / GPT-4.1-mini，生图 gpt-image-1.5 / gpt-image-1-mini），可切到 OpenRouter（DeepSeek v4 + Qwen Image 2.1）。服务商差异只在 `llm/router.py` 和 `tools/image.py`，其余代码不变。

生成引擎（`inplay_engine`）只依赖端口接口（`StoryStore`、`AssetStore`、`EventSink`）。API 和 worker 注入 Postgres 实现，测试和评估脚本注入内存实现。引擎、API 和前端共用同一套 Pydantic 契约（导出成 TypeScript 类型）。

---

## Agent 架构

<sub>图例：<b>金色</b> = LLM 节点 · <b>青色</b> = 确定性代码 / 规则 · <b>绿色</b> = 生图模型 · <b>红色六边形</b> = 人工确认点 · <b>灰色虚线</b> = 规划中（P1）</sub>

### 流水线总览

<p align="center"><img src="doc/diagrams/agent-pipeline.png" alt="Agent pipeline overview" width="70%"></p>

四个 LangGraph 子系统分成三个后台任务运行。**每个阶段之间由作者确认**，人始终在环里，中途离开几天再回来也可以。每次运行开始时从 Postgres 读取最新产物，结束时写回，内存里不挂起任何东西。

- **子系统之间靠产物衔接，不靠消息。** 每个子系统产出一份带版本的 Pydantic 产物（StoryBrief → 角色 → 故事地图 → 画面），存进 Postgres，下游只读取。
- **子系统内部，各 agent 共享一份有类型的图状态。** "写 → 审 → 改"的循环是带硬性轮数上限的条件边。
- **小修改走 fast 队列。** 补一个字段、写一个场景、重绘一张图，都不会重跑整个子系统。

### 并行与依赖

<p align="center"><img src="doc/diagrams/generation-dag.png" alt="Generation DAG: parallel steps and dependencies" width="58%"></p>

上图是生成流程的依赖图：箭头表示"必须等前一步做完"，并排、之间没有箭头的步骤同时运行。**虚线框是这一轮提速新加的并行**，实线框是原有的流程。

另外两项提速不在图里：
- 模型调用改成边生成边返回，约 25 秒没开始输出、或中途停顿 30 秒就判定卡住并立刻重发；
- 场景提示词的前半段对同一个故事完全相同，可以命中服务商的缓存。

- **能并行**：
  - 理解想法和内容安全检查；
  - 各个角色同时写，并且每写完一个就画他的头像；
  - 头像和"文字版故事"同时进行；
  - 每一幕的地图建好就开写这一幕的场景，同时建下一幕；
  - 所有场景的图同时画（最多 16 张，先画封面）。
- **必须等**：
  - 三个任务之间各有一个作者确认点；
  - 规划故事线大纲是一次全局调用；
  - 幕与幕之间要接上前一幕的出口；
  - 一个场景要等它前面的场景写完，才能读到前面实际发生了什么；
  - 校验和修复要等整张图完成，修复改动了哪个场景，只重写那一个。

### ① 意图系统（Intent System）

<p align="center"><img src="doc/diagrams/intent-system.png" alt="Intent System" width="62%"></p>

把一句想法变成 **StoryBrief（故事设定）**。`intent_parser` 抽取题材、用途、基调、必须包含和必须避免的内容，并给每项打置信度。`safety_gate` 结合关键词规则和审核模型，拒绝违规题材并说明原因。`brief_composer`（强模型）写出完整设定：标题候选、一句话简介、角色提示、目标规模和画风，缺的部分用合理的默认值补上。规划中（P1）：关键字段不确定时，由 `clarifier` 最多问两个问题（每个都带默认答案）；再由 `brief_reviewer` 检查有没有遗漏。

### ② 角色系统（Character System）

<p align="center"><img src="doc/diagrams/character-system.png" alt="Character System" width="56%"></p>

生成 **3–5 个角色**和头像。`cast_planner` 决定角色席位，以及哪个席位负责落实哪项必须包含的内容。`character_writer` 每个席位跑一次，**并行执行**（LangGraph `Send`）。`cast_assembler` 合并角色、建立关系图，并把每张角色卡实时推到工坊。`avatar_generator` 用固定种子并行画出所有头像。运行结束后，作者的修改走普通 API；fast 队列的小任务负责补空字段（绝不覆盖作者写的内容）或重画一张头像。确认角色后，数据库触发器**锁定角色**，并把故事线任务放进队列。

### ③ 故事系统（Story System）

<p align="center"><img src="doc/diagrams/story-system.png" alt="Story System" width="88%"></p>

一个任务里跑两个子图。

**故事线架构**搭骨架。`plot_planner`（强模型）规划冲突、分幕、分支与汇合、结局，以及每一幕的深度上限。`graph_builder` **按幕逐段**生成地图，作者能看着它一幕幕展开。纯确定性的 `graph_validator`（和前端同一套规则）检查：无环、唯一起点、每个场景 2–4 个选项、至少两个结局、所有节点可达。有错误时先让 LLM `graph_repairer` 修一轮（只打最小补丁，不重写），仍不通过再用确定性的机械修复兜底。

**场景制作**写内容。`dag_writer` 在**一个场景的所有前序场景都写完后**立即开写，所以很多 `scene_writer` 能并行，同时每个场景都能看到之前真正发生了什么。每个场景产出旁白、对白（只能由已锁定的角色说）、选项文字和画面说明。

### ④ 画面系统（Visual System）

<p align="center"><img src="doc/diagrams/visual-system.png" alt="Visual System" width="40%"></p>

为每个场景画一张图。`select_dirty_nodes` 只挑画面过期的场景：新场景，或者描述、出场角色、画面说明改过的场景；只改标题、对白或选项文字不会触发重绘。`prompt_builder` 用代码模板（不调用大模型）把画面说明变成生图提示词，并找出画面里出现的角色。`image_generator` 调用 Qwen Image，带上故事画风、**最多四张角色头像作参考图**和固定种子，让同一个角色在不同场景里长相一致。规划中（P1）：用视觉模型做 `image_checker`，人物和头像差太多时重画一次。

**成本控制**：模型分强 / 中 / 便宜三档路由，每个循环都有硬性轮数上限，每次调用都记进成本账本。一个完整故事约 4 元，在 5 元目标以内。

---

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | Next.js 14（App Router）· React 18 · TypeScript · Tailwind CSS · Radix UI · Framer Motion |
| 故事地图 / 图表 | React Flow 12 + dagre 自动布局 · 手写 SVG 图表（故事流向、趋势线） |
| 前端数据 | TanStack Query 5 · Zustand · fetch-event-source（SSE） |
| 后端 | Python 3.12 · FastAPI · Pydantic 2 · asyncpg（直接写 SQL）· Pillow |
| 任务与推送 | arq（bulk / fast 两个队列）· Redis（任务队列 + Streams 事件流） |
| 生成引擎 | LangGraph · OpenAI SDK（OpenAI 或 OpenRouter，按 `LLM_BACKEND`）· Jinja2 提示词模板 |
| 模型 | 文字 `deepseek/deepseek-v4-pro`（关闭思考）· 审核 `deepseek-v4-flash` · 生图 `qwen/qwen-image-2.1-turbo` |
| 数据库 | Supabase Postgres 17（只当数据库用，RLS 全开）· 自写迁移脚本 |
| 工程 | pnpm workspace + uv workspace · Vitest · pytest · ruff · Docker（Redis、测试库） |

---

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
