# InPlay MVP 方案

> **2026-10-29 更新：身份方案已改为账号登录**（用户名 + 邮箱验证码 + 密码；没登录也能游玩社区故事）。详见 `InPlay_工程架构设计.md` 第 20 节。本文中"游客 ID / 不做登录 / `X-InPlay-User`"的描述以第 20 节为准。


> 对应文档：`InPlay_项目思路.md`（产品全貌）、`InPlay_Agent架构方案.md`（生成引擎）、`InPlay_界面设计.md`（界面和路由）、`InPlay_数据库设计.md`（数据层）、`InPlay_工程架构设计.md`（代码结构、类和接口签名、错误码、验收标准）。本文件只描述 MVP：要做哪些界面、功能、架构、接口、工作流和文件结构，以及它怎么一步步扩展成完整的产品。
>
> 最后更新：2026-10-28

---

## 目录

1. [MVP 一句话和分期](#1-mvp-一句话和分期)
2. [四个界面](#2-四个界面)
3. [创作流程与阶段状态](#3-创作流程与阶段状态)
4. [故事结构规则](#4-故事结构规则)
5. [游玩](#5-游玩)
6. [数据与数据飞轮](#6-数据与数据飞轮)
7. [系统架构与运行方式](#7-系统架构与运行方式)
8. [数据模型](#8-数据模型)
9. [故事地图格式与流式事件](#9-故事地图格式与流式事件)
10. [接口模块](#10-接口模块)
11. [工作流](#11-工作流)
12. [文件结构与扩展点](#12-文件结构与扩展点)
13. [视觉风格](#13-视觉风格)
14. [分工](#14-分工)

---

## 1. MVP 一句话和分期

> 一个电脑网页应用。用户在大厅输入故事想法 → AI 整理出故事设定，并生成角色和头像 → 确认锁定 → AI 生成故事地图（DAG），地图一幕一幕展开，用户可以编辑 → 生成场景图 → 试玩 → 发布到社区 → 任何人都能玩 → 作者在故事地图的数据视图和**数据看板**上看到自己作品的统计（每一条边的流量、每个节点、每条路线），据此修改、再发布，形成数据飞轮。

**一个身份**：每个用户既能玩也能创作，不区分 B 端和 C 端。
**身份**：MVP 不做登录。浏览器第一次打开时生成一个游客 ID（存在 localStorage），之后每个请求都带上；"我的作品""我的游玩""只能看自己作品的数据"都按这个 ID 判断。换浏览器或清空浏览器数据，就相当于换了一个人。
**不做**：场景模板、手机端、外部平台发布、自动生成第二版和 A/B 测试、参考素材上传、配音、视频、实时 NPC 对话、Dify、公网部署（不买服务器和域名，MVP 只在本地预览）。

| 期 | 截止 | 目标 |
|---|---|---|
| **P0** | 11 月 2 日 18:00（中期报告） | 端到端最小链路在本地跑通（`pnpm dev` 后用浏览器打开 `localhost:3000` 预览；不部署公网，见下表） |
| **P1** | 11 月底 | 追问；设定、角色、故事线的审查循环和连贯性检查；叙述者面板（局部改写）；逐字流式输出；生成限流；分享短链；数据看板补齐路线、版本对比、改进提示、我的游玩、导出；社区完成率排序和热度分数；图片一致性检查；视觉打磨；用户实验 |
| **P2** | 12 月中 | 数据飞轮第三层（汇总数据反哺生成）；洞察 agent 写数据总结；结局动作（优惠券、学习报告）；消融实验 |

**P0 做什么、不做什么**
| P0 做 | 推迟到 P1 |
|---|---|
| 大厅输入想法 → 设定和角色一次生成 → 改设定、编辑角色 → 确认锁定 | 追问 |
| 故事线生成：按幕生成骨架 + 写内容；代码校验 + 自动修复 1 轮 | 设定、角色、故事线的审查循环；连贯性检查 |
| 地图编辑：拖拽、加节点、加边、删除、改文字、"续写这一段" | 叙述者面板 |
| 画面生成（只处理待重绘的节点）→ 试玩 → 发布 | 图片一致性检查 |
| 社区游玩（最新、最热）和埋点 | 社区完成率排序、热度分数、分享短链 |
| 地图数据视图；数据看板的全部作品、概览、边流量、节点 | 路线、版本对比、改进提示、我的游玩、导出 |
| Redis：生成事件流、任务队列、锁 | 逐字流式输出、生成限流、LangGraph checkpointer |

---

## 2. 四个界面

详细的布局、跳转和路由参数见 `InPlay_界面设计.md`。

| 界面 | 路由 | 内容 |
|---|---|---|
| **大厅** | `/` | 顶部一个大输入框"每个故事，都从一句话开始"；下方社区故事墙（大封面卡片，显示游玩次数和完成率；按最新、最热排序，P1 加完成率）；顶栏"数据看板"和游客头像；头像打开"我的"侧栏：游客昵称、我的作品（带状态、游玩数和完成率）、玩过的故事、数据看板入口。没有登录 |
| **故事工坊** | `/studio/[id]` | 全屏故事地图。顶部：设定标题、步骤条（Ⅰ 角色 Ⅱ 故事线 Ⅲ 画面 Ⅳ 试玩与发布）、"编辑 / 数据"切换、"有未发布的修改"标记；右侧抽屉：编辑设定、角色或节点，数据模式下显示所点节点或边的数据，并可一键跳到数据看板；底部：规则校验提示条；左下：叙述者面板（P1） |
| **数据看板** | `/dashboard`、`/dashboard/[storyId]` | 用户自己的数据中心（只能看自己的作品）。`/dashboard` 有"全部作品"和"我的游玩"两个分页；`/dashboard/[storyId]` 有概览、**边流量**、节点、路线、版本对比、改进提示。详见 6.2 |
| **游玩** | `/play/[storyId]?mode=live\|preview` | 全屏场景图，底部对白和角色头像，选项以文字列表出现；正式游玩永远播放当前发布版本；试玩（preview）只有作者能用，读取草稿，不写数据库 |

---

## 3. 创作流程与阶段状态

```
idea → characters → characters_locked → storyline → storyline_confirmed → rendered → published
```

- **`stories.stage` 是唯一的产品状态**，步骤条按它显示。它**只往前走**，表示"到达过的最远一步"。
- **唯一不可逆的操作是角色锁定**。
- **每次"确认"自动触发下一阶段的生成任务**，不需要再点"生成"按钮；"重新生成"是手动按钮。
- 发布后可以继续修改草稿，再发布就产生新版本；stage 保持 `published`。

| stage | 含义 | 什么时候进入 |
|---|---|---|
| `idea` | 已创建，设定和角色正在生成 | `POST /stories` |
| `characters` | 设定和角色生成完，可以编辑 | `intent_characters` 任务完成 |
| `characters_locked` | 角色已锁定，故事线正在生成 | 确认角色 |
| `storyline` | 故事线生成完，可以编辑 | `storyline` 任务完成 |
| `storyline_confirmed` | 故事线已确认，画面正在生成 | 确认故事线 |
| `rendered` | 所有节点都生成过一次画面 | `visual` 任务完成 |
| `published` | 至少发布过一次 | 发布 |

| 步骤 | 用户做什么 | 系统做什么 |
|---|---|---|
| ① 说出想法 | 在大厅输入想法 | 创建故事，投递 `intent_characters` 任务：意图理解整理出故事设定（标题、一句话简介、基调、画风等），接着生成角色 |
| ② 角色 | 在设定卡里修改标题、简介、基调、画风（基调和画风在角色确认后锁定；标题和简介之后随时可改）；修改、删除、新增角色（总数 2–6 个）；新增的角色可以点"续写简介"补全空字段、点"重绘头像"；**所有头像都生成好后**才能点"确认角色" | 流式生成 3–5 个角色（名字、身份、性格、简介、外貌描述）和头像；修改外貌或画风后不自动重绘，只提示"可以重绘头像"；确认后**锁定**，后端拒绝之后的修改，并自动投递 `storyline` 任务 |
| ③ 故事线 | 生成期间地图**只能看、不能改**；生成完成后拖拽、加节点、加选项、删除、改文字，对空节点点"续写这一段"；**没有结构错误、并且每个节点的内容都写好**后，点"确认故事线" | 按幕生成骨架（节点和边），完整校验，自动修复 1 轮，再按拓扑层并行写每个节点的内容，全部流式推送；确认后自动投递 `visual` 任务 |
| ④ 画面 | 等待节点缩略图逐个亮起；可以对单个节点重绘；之后修改过的节点显示"待重绘"，点"重绘 N 个节点" | 用角色头像作参考图、加统一画风，为待重绘的节点生成场景图（哪些修改会变成待重绘，见 W3） |
| ⑤ 试玩与发布 | **故事线生成完成后，任何时候都可以试玩**（没有画面的节点用画风色块代替）；发布时从场景图里选一张作封面、确认标题和简介（默认取设定里的，改了会同步回设定）、选择"公开到社区"或"不公开（只能通过链接进入）" | 发布前检查：结构规则 + 每个节点都有内容和画面 + 没有待重绘的节点 + 内容安全；保存成不可变的版本快照（含节点坐标和当时的草稿修订号） |

**确认之后再修改**："确认故事线"只在第一次用来触发画面生成。之后再修改不需要重新确认，改过的节点标记为"待重绘"即可。

**重新生成**：重新生成角色或故事线会覆盖当前草稿，点击前弹确认窗。角色锁定后不能再重新生成角色。

**设定的唯一来源**：设定卡和发布弹窗里改的标题、简介都存成新版本的 StoryBrief，并同步到 `stories.title / logline`（列表和社区用这两列）。

**发布之后**
- 当前草稿的修订号和当前版本记录的修订号不一致时，工坊顶部显示"有未发布的修改"。
- 作者可以随时把故事改成"公开 / 不公开 / 下架"，不需要发布新版本。下架后社区和链接都不能再玩。

---

## 4. 故事结构规则

1. 必须是 **DAG**：不能有环，添加会形成环的边时直接拒绝。
2. 只有 **1 个起点**。
3. **非结局节点有 2–4 条出边**，每条出边是一个选项。
4. **结局节点没有出边**。
5. **所有节点都能从起点到达**。
6. **任意一条路线都能走到某个结局**。
7. **两个节点之间最多一条边**：同一个节点的几个选项必须通向不同的节点。
8. 对白的说话人必须是**已锁定的角色**（或旁白）。
9. **规模**：节点 12–20 个（含结局），结局 3–5 个，从起点到任意结局走 4–7 步；鼓励多个选项汇合到同一个节点，避免节点数爆炸。
10. **角色**：每个故事 2–6 个。

**不支持只有"继续"的线性节点**：较长的场景放在同一个节点里，用多句对白承载。这样每个节点都会产生选择数据。

**错误和警告**
- **错误**（不改就不能确认故事线和发布）：规则 1–8，外加至少 2 个结局。
- **警告**（只提示，不阻止）：规则 9 的规模范围（节点 12–20、结局 3–5、深度 4–7）。AI 生成时必须遵守；用户自己编辑后超出范围只显示警告。

**两级校验**
- **生成过程中（增量）**：只检查引用的节点和角色存在、没有形成环、说话人合法。半成品图上"出边 2–4 条""可达"这类规则一定不满足，所以不在这时检查。
- **完整校验**：生成结束、每次保存、确认故事线和发布时，检查以上全部规则。
- 后端是 `packages/engine/tools/graph_rules.py`；前端有一份同规则的 TS 版本，用来实时提示。

---

## 5. 游玩

- **只支持电脑浏览器**。
- 全屏图文播放：场景图、场景描述、逐字显示的对白（带说话角色的头像）、2–4 个选项。
- 到达结局：显示结局文字和结局类型（好 / 中性 / 坏），可以再玩一次或返回大厅。
- 所有内容在发布前已生成，**游玩时不调用大模型**，每次游玩成本接近 0。
- **正式游玩（live）**：永远播放当前发布版本，写入游玩记录和埋点；作者本人的局不计入统计。
- **试玩（preview）**：只有作者能用，故事线生成完成后随时可以试玩；直接读取草稿在浏览器里播放，**不写数据库、不上报埋点**；可以从任意节点开始。
- **不需要登录**。玩过的故事按游客 ID 记录，出现在"我的游玩"。
- **合规标识**：标题画面和结局页底部有一行小字"本故事由 AI 辅助生成"。
- 不公开的故事只能通过链接进入；下架的故事不能玩。

---

## 6. 数据与数据飞轮

### 6.1 埋点：每次游玩记录什么
| 事件 | 什么时候发 | 带的数据 |
|---|---|---|
| `session_start` | 开始游玩 | story_id、版本、来源（社区 / 链接 / 直接访问） |
| `node_enter` | 进入节点 | node_id |
| `choice` | 做出选择 | node_id、edge_id |
| `node_exit` | 离开节点 | node_id、停留毫秒数 |
| `ending_reach` | 到达结局 | node_id、结局类型 |
| `heartbeat` | 每 15 秒一次 | node_id（只用来更新最后活跃时间，不入库） |

- **隐私**：不收集任何个人信息，不需要账号。玩家用游客 ID（存在 localStorage）；游玩记录只用于本人的"我的游玩"和作者看到的汇总统计，作者看不到具体某个人。开始游玩前告知数据用途。
- 每个事件带 uuid，重复上报会去重；前端批量上报，关闭页面时用 `sendBeacon` 补报。
- **一局怎么结束**
  - 到达结局 = **完成**（completed）。
  - 点"再玩一次"或"重新开始" = **放弃**（abandoned）：算作未完成，但不计入任何节点的流失。
  - 没到结局、30 分钟没有新事件 = **流失**（dropped），记在最后到达的节点。

### 6.2 发布者能看到的统计（只能看自己的作品）

**① 地图上的数据视图**（故事工坊切到"数据"）

数据视图显示**所选发布版本的快照**（用快照里的坐标排版），不是当前草稿。

| 地图元素 | 表示什么 |
|---|---|
| 边的颜色（冷色 → 暖色） | 从这个节点出发时，选这个选项的比例 |
| 边的粗细，以及边上光点流动的密度 | 走这条边的人数 |
| 节点亮度 | 到达这个节点的玩家比例 |
| 节点上的红色标记 | 在这里流失的人数 |
| 结局节点上的百分比 | 结局分布 |
| 高亮路线 | 最热门的前 3 条完整路线 |

点击某个节点或边，抽屉里显示它自己的数据：到达人数、到达率、停留时长中位数、流失人数、各选项人数。

**② 数据看板**（独立界面，只能看自己的作品）

- `/dashboard`：左侧是"全部作品"和"我的游玩"，下面是作品列表。
- `/dashboard/[storyId]`：主区域按分页展示。顶部有版本筛选（默认当前版本，可以选任何一个历史版本；"全部版本合计"只在概览提供）和时间范围筛选（今天、7 天、30 天、全部）；右上角有一个小地图，点表格里的某一行，会在小地图上高亮对应的节点或边，也可以一键跳到故事工坊的数据视图。

| 分页 | 显示什么 | 期 |
|---|---|---|
| **全部作品**（`/dashboard?tab=works`） | 总游玩次数、总玩家数、平均完成率；每个作品一行：游玩次数、完成率、最近 7 天趋势小图（都是所有版本合计）；点击进入该作品 | P0 |
| **概览** | 指标卡：游玩次数、独立玩家数、完成率、平均时长、平均经过节点数、流失率，另外显示"进行中 N 局"；每日趋势图（游玩次数和完成率）；结局分布图；来源分布（社区 / 链接 / 直接访问） | P0 |
| **边流量** | 每一条边一行（见下表），可按任意列排序、按起点节点筛选；点击一行看这条边的每日流量趋势 | P0 |
| **节点** | 每个节点一行：到达人数、到达率、停留时长中位数、流失人数、流失率、出边数；可排序 | P0 |
| **路线** | 完整路线排行：路线（节点序列）、走过的局数、占比、到达的结局；漏斗图展示从起点到各结局的人数递减 | P1 |
| **版本对比** | 选两个版本，并排比较完成率、平均时长、结局分布、流失最多的节点；共同的边并排比较流量占比 | P1 |
| **改进提示** | 按规则生成的提示，例如"节点「房东的邮件」流失率 45%，全故事最高""选项「先转定金」被选比例 82%，另一个选项几乎没人选"；点击跳到对应节点 | P1 |
| **我的游玩**（`/dashboard?tab=plays`，属于用户，不属于某个作品） | 作为玩家：玩过的故事、到达过的结局、解锁的结局占比、游玩时长 | P1 |
| **导出** | 边流量、节点、路线三张表右上角的"导出 CSV"按钮，不单独占分页 | P1 |

**边流量表的每一列**
| 列 | 口径 |
|---|---|
| 起点节点 → 终点节点 | 节点标题 |
| 选项文字 | 边的 label |
| 选择次数 | 这条边被走过的次数（包括进行中的局） |
| 起点内占比 | 选择次数 ÷ 到达起点节点后做出选择的次数 |
| 全局占比 | 走过这条边的局数 ÷ 总局数 |
| 独立玩家数 | 走过这条边的不同玩家数 |
| 选择前停留时长 | 在起点节点停留时长的中位数（只算选了这条边的局） |
| 之后的完成率 | 走过这条边、已结束的局中，最终到达结局的比例 |
| 之后的流失 | 走过这条边后，在下一个节点流失的局数 |
| 最常到达的结局 | 走过这条边的局最常到达哪个结局 |
| 趋势 | 最近 7 天每天的选择次数小图 |

**指标口径**
- **游玩次数** = 开始的局数（包括进行中的局）。
- **独立玩家数** = 不同游客 ID 数。
- **完成率** = 完成的局 ÷ 已结束的局（完成 + 流失 + 放弃）。进行中的局不算。
- **平均时长** = 已结束的局从开始到结束的时间。
- **流失** = 只算 `dropped`，记在最后到达的节点；放弃不计入节点流失。
- **选择次数实时计入**（包括进行中的局），所以地图会随玩家的选择立刻变色。
- 只统计正式游玩，排除作者本人的局；试玩本来就不写数据库。
- **"一天"按北京时间（Asia/Shanghai）划分**。

### 6.3 数据飞轮
```
作者发布故事 → 玩家在社区里玩 → 每一次游玩都被记录
      ↑                                      ↓
 故事更好，                      ① 作者看到自己作品的统计和改进提示，修改后再发布（新版本）
 来玩的人更多                    ② 社区按热度和完成率排序，好故事被更多人看到
      ↑                          ③ 平台匿名汇总所有故事的数据，改进 AI 生成故事线的默认做法
      └──────────────────────────────────┘
```

| 层 | 做什么 | 怎么实现 | 期 |
|---|---|---|---|
| ① 作者层 | 作者看统计 → 修改 → 再发布 → 对比新旧版本 | 地图数据视图、数据看板的全部作品 / 概览 / 边流量 / 节点（P0）；路线、版本对比、改进提示、导出（P1） | P0 / P1 |
| ② 社区层 | 好故事被更多人看到，带来更多数据 | P0：按最新、最热（总局数）排序。P1：热度分数 `hot_score = log(1 + 近 7 天局数) × (0.5 + 完成率) × e^(−发布天数/14)`，每小时更新；至少 10 局的故事才参与完成率排序 | P0 / P1 |
| ③ 生成层 | 让下一个故事一开始就更好 | 每天汇总所有已发布故事的结构特征和完成率，**只调整两个参数**：节点数范围、第一个选择出现的位置，另外附一段写作建议；已发布的故事不到 20 个时只展示结果，不自动生效（用开关手动启用）；报告里如实说明样本量的局限 | P2 |

---

## 7. 系统架构与运行方式

```
┌──────── 前端 Next.js：大厅 / 故事工坊 / 数据看板 / 游玩 ────────────┐
│  故事地图：React Flow + 自动布局（编辑图层 + 数据图层）                  │
│  SSE 接收  埋点 SDK  图规则校验（TS 版）  游客 ID（localStorage）         │
└───────────────┬────────────────────────────────────────────────┘
                │ 同域 /api：REST + SSE
┌───────────────▼──────────────── 后端 FastAPI ──────────────────────┐
│  路由：stories / characters / graph / render / jobs / publish /       │
│        community / play / analytics / me                             │
│  服务：游客身份、图规则校验、版本快照、事件写入、指标计算、图片读取        │
└───────┬───────────────────────────────────────────────────┬──────┘
        │ Redis：arq 任务队列（fast / bulk）、生成事件流、锁           │
┌───────▼───────── worker：LangGraph 引擎 + arq 定时任务 ─────────┐   │
│ ① 意图理解 → ② 角色设计 → ③ 故事设计 → ④ 画面生产（见 Agent 方案） │   │
│ 定时任务：流失判定、任务对账（P0）；每日汇总、社区分数、改进提示（P1） │   │
└──────────────────────────────────────────────────────────────┘   │
┌──── Supabase Postgres（唯一的数据来源，图片也存在里面）─────────────────┘
```

- **运行方式：MVP 只在本地运行**。`pnpm dev` 一条命令在本机启动 Next.js（3000 端口，把 `/api` 代理到 FastAPI 的 8000 端口，避免跨域）、FastAPI、两个 worker 和 Redis（Docker）；数据库用托管的 Supabase（东京区域）。不买服务器、不配域名；以后需要公开链接时再按工程架构设计 14.3 部署。
- **Supabase 只当数据库用**：国内网络访问不了 `*.supabase.co`（Supabase 的登录、图片存储、前端接口都走这个域名），但能访问数据库连接地址 `*.pooler.supabase.com`。所以不用 Supabase 的登录和 Storage，**图片存进数据库**，前端通过 `/api/assets/{id}` 加载；前端不直连 Supabase 的任何东西。
- 大模型、生图、内容审核都通过 **OpenRouter**（一个 Key）：文字用 DeepSeek（强模型和中档 deepseek-v4-pro，审核 deepseek-v4-flash），生图用 Qwen Image 2.1 Turbo（支持参考图和固定种子）。模型 id 和价格见 `InPlay_配置指南.md` 第 4 节。
- 开发和线上共用**一个** Supabase 项目；自动化测试用本地临时 Postgres，不连线上库。
- 生成是异步任务，进度和内容通过 SSE 推送；断线重连时前端先拉快照，再接增量。
- 定时任务全部由 worker 里的 arq cron 执行，不用 pg_cron。
- 每次模型调用记录 token 数和图片数，用于计算单故事成本。

---

## 8. 数据模型

**以 `InPlay_数据库设计.md` 为准**，这里只列主要的表。

| 分组 | 表 | 期 |
|---|---|---|
| 用户 | `profiles`（游客，id 就是浏览器生成的游客 ID） | P0 |
| 创作 | `stories`（含 stage、revision、visibility）`story_briefs` `plot_outlines` `story_messages` `characters` `nodes` `edges` `assets`（图片二进制也存在这里） | P0 |
| 生成 | `generation_jobs` `llm_calls` | P0 |
| 发布 | `story_versions`（不可变快照，含坐标和草稿修订号） | P0 |
| | `share_links` | P1 |
| 游玩 | `play_sessions`（只有正式游玩）`play_events` | P0 |
| 统计 | `story_stats_daily` `node_stats_daily` `edge_stats_daily` `path_stats` `improvement_hints` `community_scores` | P1 |
| 数据飞轮 | `story_features` `generation_defaults` | P2 |

---

## 9. 故事地图格式与流式事件

**这是全队并行开发的前提，最先定下来。**
- **唯一来源**是 `packages/engine/contracts/` 里的 Pydantic 模型。由它导出 JSON Schema 到 `packages/story-schema/`，再生成前端用的 TS 类型。
- 字段名和数据库一致；所有 id 都是数据库生成的 uuid（下面的示例用短字符串示意）。

**版本快照 graph_json**
```json
{
  "schema_version": "1.0",
  "story": { "title": "...", "logline": "...", "tone": "...", "art_style": "..." },
  "characters": [
    { "id": "c-1", "name": "Lena", "role": "学伴", "bio": "...", "avatar_url": "/api/assets/a-1" }
  ],
  "start_node": "n-1",
  "nodes": [
    {
      "id": "n-1", "title": "落地法兰克福", "act_ref": "act1",
      "narration": "场景描述……",
      "lines": [{ "speaker": "c-1", "text": "你好，我是你的学伴。" }],
      "character_ids": ["c-1"],
      "image_url": "/api/assets/a-7",
      "is_ending": false, "ending_type": null,
      "pos": { "x": 0, "y": 0 }
    },
    {
      "id": "n-9", "title": "顺利入住", "act_ref": "act3",
      "narration": "……", "lines": [], "character_ids": [],
      "image_url": "/api/assets/a-15",
      "is_ending": true, "ending_type": "good",
      "pos": { "x": 1200, "y": 80 }
    }
  ],
  "edges": [{ "id": "e-1", "from": "n-1", "to": "n-2", "label": "先去市政厅落户", "sort_order": 0 }]
}
```
- `lines[].speaker` 是角色 id，旁白为 `null`。
- 图片地址都是相对地址 `/api/assets/{asset_id}`，图片本身存在数据库里。
- `pos` 是发布时的坐标：用户拖过的节点用用户的坐标，其余用自动布局的结果。数据视图按它排版。

**流式事件**（下面是简写，完整字段见 `InPlay_工程架构设计.md` 第 5.8 节，例如 `node_added` 带完整的节点对象，每条事件都带写库后的 `revision`）

大模型按幕分块输出（每一幕一个 `GraphChunk`），内容按节点输出。后端校验、写库后，把它们拆成单条事件经 SSE 推给前端；前端按 80ms 的间隔依次浮现。断线重连时，前端先拉快照（`GET /stories/{id}/graph`），再接增量，重复的事件按 id 去重。
```json
{"type":"brief_ready","brief":{"title":"...","logline":"...","tone":"...","art_style":"..."}}
{"type":"character_added","id":"c-1","name":"...","role":"...","bio":"..."}
{"type":"avatar_ready","id":"c-1","url":"/api/assets/a-1"}
{"type":"node_added","id":"n-3","title":"房东的邮件","act_ref":"act1","is_ending":false}
{"type":"edge_added","id":"e-5","from":"n-3","to":"n-4","label":"先转定金"}
{"type":"node_content","id":"n-3","narration":"...","lines":[{"speaker":"c-1","text":"..."}]}
{"type":"image_ready","id":"n-3","url":"/api/assets/a-9"}
{"type":"validation","ok":false,"issues":[{"target":"n-5","rule":"out_degree","message":"只有 1 个选项"}]}
{"type":"stage_changed","stage":"storyline"}
{"type":"error","message":"..."}
{"type":"done"}
```

---

## 10. 接口模块

所有接口都在同域的 `/api` 下；每个请求带请求头 `X-InPlay-User: <游客 ID>`。

| 模块 | 接口 | 期 |
|---|---|---|
| 身份 | 没有登录接口；后端收到新的游客 ID 时自动建一条 `profiles`。`GET /me`、`PATCH /me {nickname}` | P0 |
| 图片 | `GET /assets/{id}`（从数据库读 webp，长期缓存，不需要游客 ID） | P0 |
| stories | `POST /stories {idea}`（创建故事，并投递 `intent_characters` 任务）`GET /stories/{id}` `PATCH /stories/{id}`（标题、简介随时可改；基调、画风在角色锁定后拒绝修改；可见性发布后才有意义）`DELETE /stories/{id}`（软删除）`GET /stories/{id}/graph`（草稿快照：设定、角色、节点、边；试玩也用它） | P0 |
| characters | `POST /stories/{id}/characters/regenerate` `POST /stories/{id}/characters` `PATCH/DELETE /characters/{cid}` `POST /characters/{cid}/complete`（续写简介，只补空字段）`POST /characters/{cid}/avatar`（重绘头像）`POST /stories/{id}/characters/confirm`（锁定，并投递 `storyline` 任务） | P0 |
| graph | `POST /stories/{id}/storyline/regenerate` `POST/PATCH/DELETE /nodes` `POST/PATCH/DELETE /edges`（都带 revision，冲突返回 409；生成期间返回 423）`PUT /stories/{id}/positions`（拖动后的坐标，不检查也不增加 revision）`POST /nodes/{nid}/fill`（续写这一段）`POST /stories/{id}/graph/validate` `POST /stories/{id}/storyline/confirm`（投递 `visual` 任务） | P0 |
| render | `POST /stories/{id}/render`（重绘所有待重绘的节点）`POST /nodes/{nid}/render` | P0 |
| jobs | `GET /jobs/{id}` `GET /jobs/{id}/stream`（SSE）`GET /stories/{id}/jobs/active` | P0 |
| publish | `POST /stories/{id}/publish/check {revision}`（发布弹窗打开时的检查）`POST /stories/{id}/publish {revision, cover_node_id, title, logline, visibility, positions}`（`positions` 是没拖过的节点的自动布局坐标）`GET /stories/{id}/versions` | P0 |
| community | `GET /community/stories?sort=new\|hot` `GET /community/stories/{id}` | P0（P1 加 `sort=completion`） |
| play | `GET /play/{storyId}`（当前版本的快照；下架的返回 404）`POST /play/sessions {story_id, version_id, source}`（玩家取自请求头）`POST /play/sessions/{sid}/events {player_id, events}`（批量；兼容 sendBeacon，所以游客 ID 放在请求体里）`POST /play/sessions/{sid}/end {player_id, reason: "restart"}` | P0 |
| analytics（只能看自己的作品；都支持 `?version=&range=today\|7d\|30d\|all`） | `GET /analytics/stories/{id}/map`（地图数据视图用：节点和边的统计、热门路线）`GET /analytics/stories/{id}/summary`（概览指标、结局分布、来源）`GET /analytics/stories/{id}/trend`（每日趋势）`GET /analytics/stories/{id}/edges?sort=&from_node=`（边流量表）`GET /analytics/stories/{id}/edges/{eid}/trend`（单条边的每日流量）`GET /analytics/stories/{id}/nodes`（节点表）`GET /analytics/overview`（全部作品） | P0 |
| | `GET /analytics/stories/{id}/paths`（路线排行和漏斗）`GET /analytics/stories/{id}/export?table=edges\|nodes\|paths`（CSV）`GET /analytics/stories/{id}/compare?a=&b=`（版本对比）`GET /analytics/stories/{id}/hints`（改进提示） | P1 |
| me | `GET /me/stories`（带状态、游玩数和完成率） | P0 |
| | `GET /me/plays`（我的游玩：玩过的故事、到达的结局） | P1 |
| clarify | `POST /stories/{id}/clarify`（回答追问） | P1 |
| narrator | `POST /stories/{id}/narrator {message, node_ids}`（叙述者面板：只改写所选节点的内容，不改结构） | P1 |
| share | `POST /stories/{id}/share`（生成短链）`GET /s/{code}` | P1 |

P0 的分享链接就是 `/play/{storyId}?src=link`。另有 `GET /api/healthz`（启动检查）。完整的请求和响应字段、错误码见 `InPlay_工程架构设计.md` 第 8 节。

---

## 11. 工作流

### W1 设定和角色（`intent_characters` 任务，bulk 队列）
想法 → 意图理解（`brief_ready`）→ 角色设计逐个输出角色（`character_added`）→ 并行生成头像（`avatar_ready`）→ stage 变为 `characters` → 用户改设定、增删改角色（普通接口，不经过引擎；"续写简介"和"重绘头像"是 fast 队列里的单体任务）→ 所有头像生成好 → 确认 → 锁定 → 自动投递 W2

### W2 故事线（`storyline` 任务）
读取最新的设定和锁定的角色（P2 起再读取 GenerationDefaults）→ 按幕输出骨架（`node_added`、`edge_added`；每条边放在它的终点所在的那一幕里输出，不会有悬空的边）→ 每一块先做增量校验再写库推送 → 所有幕完成后完整校验 → 不通过就自动修复 1 轮 → 按拓扑层并行写每个节点的内容（`node_content`）→ 仍有问题用 `validation` 事件在地图上标红 → stage 变为 `storyline` → 用户编辑 → 确认 → 自动投递 W3

### W3 画面（`visual` 任务）
选出所有待重绘的节点，并行生成场景图（角色头像作参考 + 统一画风 + 固定种子）→ 逐个推送 `image_ready` → 失败的节点可以单独重试 → 第一次完成时 stage 变为 `rendered`

**哪些修改会让节点变成待重绘**：场景描述、出场角色、画面描述发生变化，或者是新增的节点。改标题、对白、选项文字不需要重绘。

### W4 试玩、修改与发布
试玩（浏览器里读取草稿，不写数据库）→ 回去修改（不需要重新确认，改过的节点变成待重绘）→ 发布前检查 → 保存版本快照（含坐标和草稿修订号）→ 分享链接 `/play/{storyId}?src=link`

### W5 游玩与埋点
社区或链接 → 生成匿名 ID → 创建会话（绑定当前版本）→ 播放器按版本快照运行 → 埋点 SDK 批量上报 → 完成 / 放弃 / 流失

### W6 统计与定时任务（全部由 worker 的 arq cron 执行）
- **实时**（P0）：统计接口直接用 SQL 从 `play_sessions` 和 `play_events` 计算，数据量小完全够用。
- **每 5 分钟**（P0）：`mark_dropped`（流失判定）、`reconcile_jobs`（卡住的任务重新投递或标记失败）。
- **每天 / 每小时**（P1）：`aggregate_daily` 写入每日汇总表、`update_community_scores`、`generate_hints`、`cleanup`。数据看板优先读汇总表，当天的数据实时补上。
- **每天**（P2）：`update_generation_defaults` 汇总所有已发布故事的结构特征和完成率 → 洞察 agent 总结规律 → 更新 GenerationDefaults → 下一次 W2 生成时读取。

---

## 12. 文件结构与扩展点

下面是概要；精确到文件的结构以 `InPlay_工程架构设计.md` 第 3 节为准（例如引擎实际放在 Python 包 `packages/engine/inplay_engine/` 下）。

```
inplay/
├─ apps/
│  ├─ web/                                  # Next.js
│  │  ├─ app/
│  │  │  ├─ page.tsx                        # 大厅
│  │  │  ├─ studio/[id]/page.tsx            # 故事工坊
│  │  │  ├─ dashboard/page.tsx              # 数据看板：全部作品 / 我的游玩
│  │  │  ├─ dashboard/[storyId]/page.tsx    # 数据看板：单个作品（分页）
│  │  │  ├─ play/[storyId]/page.tsx         # 游玩
│  │  │  └─ s/[code]/route.ts               # 分享短链重定向（P1）
│  │  ├─ components/
│  │  │  ├─ lobby/        输入框、故事墙、"我的"侧栏
│  │  │  ├─ workshop/
│  │  │  │  ├─ stepper/        步骤条、编辑 / 数据切换、未发布修改标记
│  │  │  │  ├─ brief/          设定卡
│  │  │  │  ├─ characters/     角色栏、角色卡、角色编辑
│  │  │  │  ├─ map/            节点（发光）、边（光流）、自动布局、编辑图层、数据图层
│  │  │  │  ├─ drawer/         设定、节点、角色编辑；所点节点或边的数据
│  │  │  │  ├─ narrator/       叙述者面板（P1）
│  │  │  │  └─ validation-bar/ 规则提示
│  │  │  ├─ dashboard/    作品列表、指标卡、趋势图、结局分布、边流量表、节点表、路线漏斗、版本对比、改进提示、我的游玩、小地图联动
│  │  │  ├─ player/       标题画面、场景、对白、选项、结局、小地图；nodes/ 按节点类型注册
│  │  │  └─ ui/           设计系统（颜色变量、按钮、浮层、图表主题）
│  │  └─ lib/  api/  sse/  identity/（游客 ID）  graph/（布局、规则校验）  tracking/（埋点 SDK）
│  └─ api/                                  # FastAPI
│     └─ app/
│        ├─ routes/       stories characters graph render jobs publish community play analytics me
│        ├─ services/     graph_rules versioning events metrics（概览、边流量、节点、路线）hints community_score export
│        ├─ db/           asyncpg 连接池和 SQL（不用 ORM）
│        ├─ schemas/      请求、响应
│        ├─ workers/      arq：generation.py（fast / bulk 队列）  cron.py（定时任务）
│        └─ core/         配置、游客身份、功能开关
├─ packages/
│  ├─ engine/           生成引擎，目录细节见 Agent 架构方案第 10 节
│  │  ├─ contracts/  llm/  tools/  systems/  orchestrator/
│  │  ├─ ending_actions/   预留：优惠券、学习报告（P2）
│  │  └─ connectors/       预留：外部平台分发
│  └─ story-schema/     从 contracts 导出的 JSON Schema 和 TS 类型
├─ db/
│  ├─ migrations/       SQL 迁移（表、索引、RLS、触发器），由 `pnpm db:migrate` 按顺序执行
│  └─ seed/             示范故事（JSON，含图片；scripts/seed.py 导入）
├─ eval/                测试集、baseline 脚本、指标计算、消融（直接调用引擎）
├─ infra/               docker-compose.dev.yml（redis、测试用 postgres）、redis.conf
├─ scripts/             dev（一键启动）、check-env（检查配置）、db（迁移和种子）
└─ doc/                 项目思路、MVP 方案、Agent 架构、界面设计、数据库设计
```

**扩展点**：MVP 怎么长成完整产品
| 以后的功能 | 加在哪里 |
|---|---|
| 参考素材上传 | `engine/systems/intent/` 加素材解析节点 + 输入框附件 |
| 配音 | `engine/tools/tts.py` + 播放器对白组件 |
| 实时 NPC、AI 情感陪伴 | 新节点类型 `live_chat` + `player/nodes/` + 记忆存储 |
| 情景挑战、模拟经营 | 新节点类型 + 新的生成提示词 |
| 结局动作 | `engine/ending_actions/` + 结局节点字段 |
| 品牌形象设计 | 复用 `engine/systems/characters` 和 `engine/systems/visual` 的新流水线 |
| 数据洞察报告 | `engine/systems/insight/` + 统计表 |
| 外部平台分发 | `engine/connectors/` |
| 换模型或供应商 | `engine/llm/router.py`、`engine/tools/image.py` 加适配器 |

---

## 13. 视觉风格

详细规范见 `InPlay_界面设计.md` 第 4 节，这里是要点：
- **3A 游戏质感，但简洁清晰**。
- 近黑的深蓝灰背景；主色暗金（按钮、选中）；数据色冷青（地图的边、图表）；数据视图里边的颜色用冷暖渐变。
- 场景图全屏铺满，加轻微暗角和缓慢推镜；转场淡入淡出。
- 标题用衬线体，正文和界面用清晰的无衬线体。
- 面板用深色底加 1px 细描边，2px 小圆角，不用厚边框和投影；只有叠在画面上的浮层使用轻微模糊。
- 故事地图像游戏的"战役地图"：**节点是带缩略图、外圈柔和发光的卡片；边是细光线，光点沿边的方向一直缓慢流动**；生成时节点沿着边依次浮现。
- 每个界面只保留当前步骤需要的按钮，次要操作收进抽屉。

---

## 14. 分工

| 成员 | 负责的模块 |
|---|---|
| Linhan Li | 产品和统筹；`engine/contracts`（故事地图格式）、事件格式、接口约定；用户测试 |
| Yitong Guo | `engine/systems/intent`、`characters`、`story`：设定、角色、故事线、场景内容、校验和自动修复 |
| Yuntian Bao | `engine/systems/visual`、`engine/tools/image.py`、`engine/llm/`；图片存储和 `/assets` 接口；成本记录 |
| Yijia Li | 游玩运行时、埋点 SDK、`analytics` 接口、地图数据视图、**数据看板**、arq 定时任务 |
| Kexin Wang | 前端框架、设计系统和视觉风格、故事地图编辑器、游客身份、本地一键启动和 README |
| Xin Zhou | `eval/`：测试集、baseline、指标、消融；中期报告的测试部分 |
| Yujia Fan | 示范故事想法、内容安全规则、演示脚本 |
