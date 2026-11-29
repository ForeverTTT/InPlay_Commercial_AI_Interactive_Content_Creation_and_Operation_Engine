# InPlay 产品介绍视频 · 设计稿（v2.1）

> 目标：一支约 **60 秒** 的产品介绍片，**英文配音、近乎全程解说** + 英文字幕，讲清楚 **InPlay 能用在哪、怎么用、能得到什么**。
> 只讲产品，不讲系统架构、模型、实现方式。
> 本稿只定内容和呈现方式，确认后再动手做视频。

**v2 相对 v1 的改动**
- 配音改成英文，几乎全程解说；结构是"痛点 → Meet InPlay → AI-native 定位 → 功能 → 收尾"。
- 视频流程（13 个镜头、时间轴）不变。
- 画面优先用设计画布（canvas）里的截图：故事地图、角色、游玩画面都已经放了生成的场景图和人物图，比旧截图更美观。
- 所有"生成"的地方（角色生成、场景生成、故事地图）不再用磨砂玻璃占位或模糊显影，直接放真实的人物图和场景图。

---

## 1. 一句话定位与核心信息

**一句话定位**：写下一句开场，InPlay 把它变成一部员工愿意玩的互动影像；每一个选择，都变成看得懂的培训数据。

观众看完要记住三件事：

1. **快**：一句话开场，大约五分钟就能试玩。
2. **真**：员工亲手做选择、承担后果；每个判定都有制度原文作依据。
3. **可衡量**：谁在哪一幕犹豫、哪条规定最常出错，看板和培训报告直接告诉你。

**目标观众**：企业培训 / 合规负责人（主），以及做新生入学、文旅导览、品牌宣传的内容团队（次）。

**情绪曲线**：
1. 先戳痛点：培训做完了，没人知道员工会不会做。
2. 隆重登场：Meet InPlay，一个 AI 原生的互动故事工作室。
3. 展示上手有多简单。
4. 展示游玩有多投入、结果有多可衡量。
5. 收在一句有力的口号上。

---

## 2. 基本规格

| 项目 | 规格 |
|---|---|
| 时长 | 60 秒（1800 帧，30 fps） |
| 画幅 | 1920 × 1080，16:9 |
| 语言 | **英文配音** + 英文字幕（底部居中，烧录进画面）；产品界面保持中文原样 |
| 配音 | 女声，自信、温暖、有产品发布会的感觉；语速约 185 词 / 分钟（偏快、有节奏感的发布会语速），全片约 185 词，几乎不留空白 |
| 音乐 | 沿用 `video source/public/audio/bgm.wav`；配音时自动压低到 25% 左右 |
| 音效 | 沿用素材里的 click / whoosh / riser / sparkle / tick / impact / resolve |
| 视觉风格 | 与产品 v4 界面一致：浅色磨砂玻璃窗口 + 深蓝墨主色；游玩画面为深色影院风；AI 相关元素用粉蓝流体渐变 |
| 生成内容的呈现 | **人物图、场景图一律用真实图片**，不出现磨砂占位块、灰色骨架或模糊显影 |
| 制作方式 | 在现有 Remotion 工程（`video source/`）里重写分镜；界面用 canvas 截图和真实截图，需要动的部分用代码按 v4 样式复刻 |

---

## 3. 素材清单与用途

### 3.1 设计画布（canvas）截图：优先使用

画布：https://claude.ai/artifact/PujcAViMeo2RXQmtcZZb3M，本地导出在 `InPlay 界面素材/`。每个画板按 1920 宽重新渲染成高清 PNG，作为底图使用。

| 画板 | 画面里已有的生成图 | 用在哪一镜 |
|---|---|---|
| `Main.dc.html` 首页首屏 | 大号 InPlay 字标 + 三张扇形剧照 | 镜头 3、13 |
| `Main.dc.html` 创作区 | 粉蓝 AI 输入框 + 流体球 | 镜头 5 |
| `StudioWaiting.dc.html` 生成等待 | 流体球 + 清单 | 镜头 5 尾部（改成带人物缩略图，见第 5 节） |
| `StudioCharacters.dc.html` 角色 | 人物头像卡 | 镜头 6 |
| `StudioMap.dc.html` 故事地图 | **每个节点的背景就是场景图**，磨砂幕分栏，渐变连线 | 镜头 6、7（重点） |
| `PlayerTitle.dc.html` / `PlayerScene.dc.html` | 全屏场景图 + 宋体片名 / 字幕 + 选项条 | 镜头 2、8 |
| `PlayerVerdict.dc.html` | 场景图 + 纸面判定卡（违规 + 制度原文） | 镜头 9 |
| `PlayerEnding.dc.html` | 结局场景图 + 复盘 + 结局图鉴 | 镜头 9 尾部 |
| `Knowledge.dc.html` | 知识库目录 + 知识点 | 镜头 10 |
| `DashStory.dc.html` / `DashFlow.dc.html` | 作品封面、结局图鉴（带场景图）、故事流向 | 镜头 11 |
| `DashReport.dc.html` | 掌握度条形图、风险分布、AI 分析框 | 镜头 12 |

### 3.2 真实截图与生成图片

| 素材 | 位置 | 用途 |
|---|---|---|
| 真实游玩截图（《暗格之夜》） | `video source/public/shots/g01.jpg`、`g09.jpg`、`g04.jpg` | 镜头 2、8、9 的备选底图 |
| 真实角色页（5 位人物） | `shots/g15.jpg` | 从中裁出 5 张人物头像，用于镜头 5、6 |
| 真实故事地图 | `shots/g11.jpg` | 镜头 6 备选 |
| 作品 / 看板 / 报告 / 知识库截图 | `shots/03_works.png`、`04_dashboard.png`、`06_report1.png`、`07_report2.png`、`report.jpg`、`08_knowledge.png` | 镜头 10–12 的细节特写 |
| 场景图 | `InPlay 界面素材/assets/*.webp`（封面、起点、场景 1、场景 2） | 地图节点、场景生成、游玩 |
| 人物图 | `shots/avatar-0/1/2.webp` + 从 `g15.jpg` 裁出的头像 | 角色生成 |
| 音乐与音效 | `video source/public/audio/` | 全片 |

> 截图里的故事和数据是示例（《暗格之夜》《关账前四十八小时》、示例银行行为准则）。画面右下角保留一行小字 "Sample data"。

---

## 4. 英文配音全文（约 185 词）

> 每段前面是对应镜头和时间；括号里是语气提示，不念出来。

| 镜头 | 时间（秒） | 配音（英文） | 中文意思（供核对，不念） |
|---|---|---|---|
| 1 | 0.0–4.0 | (calm, a little tired) **Every year, your team clicks through the same training slides. Read. Signed. Passed.** | 每年，你的团队都在翻同样的培训 PPT。已读，已签，已通过。 |
| 2 | 4.0–7.5 | (turning point) **But when a real decision comes, will they get it right?** | 可当真正要做决定的时候，他们真的会做对吗？ |
| 3 | 7.5–10.0 | (confident, brighter) **Meet InPlay — the AI-native studio for interactive stories.** | 认识一下 InPlay——AI 原生的互动故事工作室。 |
| 4 | 10.0–14.0 | **Built for compliance training — and just as ready for onboarding, city tours and brand stories.** | 为合规培训而生，也同样适用于入职、城市导览和品牌故事。 |
| 5 | 14.0–21.0 | **Type one sentence and attach your policies. AI reads your intent, writes the brief, and casts every character — portraits included.** | 写下一句话，附上公司制度。InPlay 的 AI 读懂你的意图、写好设定、为每个角色选角，连头像一起画好。 |
| 6 | 21.0–27.0 | **Then it builds a branching storyline, act by act, and paints a cinematic scene for every moment.** | 接着按幕搭出分支故事线，并为每一个场景画出电影感的画面。 |
| 7 | 27.0–30.0 | **Change anything, anytime. Five minutes later, you're playtesting.** | 随时修改任何地方。五分钟后，你就在试玩了。 |
| 8 | 30.0–35.0 | (slower, immersive) **Your people don't read the rules — they live them. Every choice has a consequence.** | 员工不再"读"规定，而是"经历"规定。每个选择都有后果。 |
| 9 | 35.0–40.0 | **Make the wrong call, and InPlay shows exactly which policy was broken — word for word.** | 选错了，InPlay 立刻指出违反的是哪条制度，原文逐字引用。 |
| 10 | 40.0–46.0 | **Upload your handbook once. It becomes a knowledge base, so every verdict is grounded in your own source.** | 上传一次员工手册，它就变成知识库，每个判定都有你自己的原文作依据。 |
| 11 | 46.0–51.0 | (faster) **Once it's live, see where people hesitate, which paths they take, and where they drop out.** | 上线之后，看清大家在哪里犹豫、走了哪些路、在哪里离开。 |
| 12 | 51.0–56.0 | **Reports pinpoint the rules your team keeps missing — and AI suggests the fix.** | 培训报告精准指出团队总是出错的规定，AI 还会给出改法。 |
| 13 | 56.0–60.0 | (slow, warm) **Stop training for the test. Start training for the moment. InPlay.** | 别再为考试而培训，为真正的那一刻而训练。InPlay。 |

合计约 185 词。配音几乎铺满全片，只在镜头 2→3（品牌亮相前）留约 0.3 秒停顿，在结尾 "InPlay" 前留约 0.4 秒停顿。

---

## 5. 分镜（逐镜头）

镜头顺序、时长和画面流程与 v1 相同；以下更新了配音、素材来源，以及生成内容的呈现方式。时间码单位是秒，帧数按 30 fps 计算。

### 第一幕 · 钩子（0–10 秒）

#### 镜头 1　痛点（0.0–4.0 秒，帧 0–120）
- **配音**：Every year, your team clicks through the same training slides. Read. Signed. Passed.
- **画面**：
  - 浅灰蓝底上，一摞培训 PPT 页面（灰色、线框化）缓慢翻页。
  - 配合 "Read. Signed. Passed." 三个词，依次在页面上盖下三个灰色印章标签："已阅读""已签到""已考试 100 分"。
  - 最后所有页面同时变暗、失焦。
- **动效**：翻页 0.5 秒一页；印章落下时缩放 1.2 → 1，带一点抖动；结尾 0.6 秒整体变暗。
- **音效**：每个印章一声 tick，结尾低音 whoosh。

#### 镜头 2　转折（4.0–7.5 秒，帧 120–225）
- **配音**：But when a real decision comes, will they get it right?
- **画面**：
  - PPT 页面从中间裂开，透出深色影院画面：`PlayerScene` 画板（全屏场景图 + 人物）从中间横向展开到全屏。
  - 左下角浮出两个选项条，一个白色光标移上去，选项变白。
- **动效**：展开用 0.5 秒遮罩横扫（宽银幕感）；场景图缓慢推镜放大到 1.05。
- **音效**：whoosh + 一声低沉 impact。

#### 镜头 3　品牌亮相（7.5–10.0 秒，帧 225–300）
- **配音**：Meet InPlay — the AI-native studio for interactive stories.
- **画面**：
  - 切回浅色磨砂窗口，`Main` 首屏。
  - 大号 "In*Play*▶" 字标从左侧逐字出现，下方 "the AI-native studio for interactive stories" 以英文小字淡入，中文"每一幕，都由你决定"保留在界面上。
  - 右侧三张真实剧照卡片扇形飞入，中间那张上浮到最前面。
- **动效**：字标逐字母 `rise`，每个间隔 3 帧；卡片从下方 60px 旋转飞入，带轻微回弹。
- **音效**：sparkle。

### 第二幕 · 能用在哪（10–14 秒）

#### 镜头 4　四个场景（10.0–14.0 秒，帧 300–420）
- **配音**：Built for compliance training — and just as ready for onboarding, city tours and brand stories.
- **画面**：
  - 前 1.6 秒：主打的**企业合规培训**单独占满画面——银行 / 采购场景图 + 胶囊标签 "Compliance training"，镜头缓慢推近。
  - 后 2.4 秒：另外三个场景缩成小卡片快速闪过，每张 0.6 秒——Onboarding（机场 / 租房）、City tours（老城茶铺）、Brand stories（品牌故事）。
  - 最后四张收拢，飞进首页的四个用途胶囊，"企业培训"被点亮（深蓝实底）。
- **动效**：主场景从右侧滑入并推近；三张小卡与配音里的三个词卡点；收拢时缩小、飞进对应胶囊。
- **音效**：每切一格一声 tick。

### 第三幕 · 怎么用：故事设计（14–30 秒）

#### 镜头 5　一句开场 + 引入制度 + 角色生成（14.0–21.0 秒，帧 420–630）
- **配音**：Type one sentence and attach your policies. AI reads your intent, writes the brief, and casts every character — portraits included.
- **画面**（窗口内操作，镜头推近到创作区）：
  1. 粉蓝渐变边框的 AI 输入框，带 3D 流体球图标。
  2. 打字机逐字输入："新入职的采购专员，月底关账前遇到供应商送礼……"
  3. 光标点开"高级设置"，面板向下展开，勾选"示例银行行为准则 · 18 个知识点"。
  4. 光标点击"开始创作"，按钮按下回弹。
  5. **生成等待面板**：
     - 左侧是流体球和清单，依次打勾："读懂你的想法 ✓ → 写好设定 ✓ → 设计角色 ✓"。
     - 右侧**不再放磨砂占位**：随着 "casts every character" 一句，一排真实人物头像（5 张，取自 `g15.jpg` / `avatar-*.webp`）一张接一张"发牌"弹出，每张下方出现名字和身份。
- **动效**：
  - 打字速度每字 2 帧；高级设置展开 0.4 秒。
  - 清单每项间隔 0.5 秒打勾。
  - 头像像发牌一样从右侧滑入：带 3° 旋转后回正，间隔 4 帧，清晰直出、不做模糊处理。
- **音效**：键盘轻敲；click；riser 铺底；每张头像一声轻 tick。

#### 镜头 6　故事地图展开 + 场景生成（21.0–27.0 秒，帧 630–810）
- **配音**：Then it builds a branching storyline, act by act, and paints a cinematic scene for every moment.
- **画面**（以 `StudioMap` 画板为底）：
  1. 上一镜的人物头像收缩成左上角一排小圆头像，旁边标注"角色已锁定"。
  2. **故事地图按幕展开（重点）**：
     - 先出现四个幕分栏：ACT I / ACT II / ACT III / FINALE。
     - 起点"启程"出现，连线从左向右逐条画出，节点按幕依次弹出，与配音 "act by act" 卡点。
  3. **场景生成（重点，不用磨砂）**：配合 "paints a cinematic scene"，每个节点的背景**直接换成真实场景图**（canvas 地图里的效果），白字标题叠在图片暗部；结局节点带 "GOOD / OPEN / BAD / 出局" 标签。
  4. 最后镜头拉远，看到整张满是场景图的故事地图；底部状态栏："结构没有问题 · 13 个场景 · 3 个结局 · 1 个出局"。
- **动效**：
  - 连线用 SVG 描边动画，每条 0.3 秒，同一幕的线并行画。
  - 节点 `scale 0.9 → 1` 加淡入。
  - 场景图用"从左到右的光带扫过"揭开（clip-path 擦除，0.25 秒），每个节点错开 2 帧；图片始终清晰，不做模糊显影。
- **音效**：每幕一声轻 whoosh；全部场景图出现后一声 sparkle。

#### 镜头 7　随时修改、五分钟试玩（27.0–30.0 秒，帧 810–900）
- **配音**：Change anything, anytime. Five minutes later, you're playtesting.
- **画面**：
  - 光标点开一个节点，右侧抽屉滑出：顶部是这一幕的场景图（真实图片），下面是标题、对白、带"合规 / 违规"标签的选项；光标在选项上改了一个字。
  - 左侧步骤条"角色 ✓ 故事线 ✓ 画面 ✓"依次变绿；右上角计时器滚到 "04:52"，光标点击"试玩"。
- **动效**：抽屉从右侧滑入 0.3 秒；步骤打勾间隔 0.3 秒；计时器数字滚动。
- **音效**：click ×2。

### 第四幕 · 游玩（30–40 秒）

#### 镜头 8　像看电影一样进入故事（30.0–35.0 秒，帧 900–1050）
- **配音**：Your people don't read the rules — they live them. Every choice has a consequence.
- **画面**：
  1. 黑场 → `PlayerTitle` 画板（或 `g01.jpg`）：左下角大号宋体片名，"▶ 开始"按钮被点击。
  2. 切到 `PlayerScene`（或 `g09.jpg`）：底部白色宋体字幕逐字出现。
  3. 右下角两个选项条依次浮现，光标停在"02 先查看投标名单"上，选项变白。
- **动效**：场景图缓慢推镜；字幕逐字（每字 2 帧）；选项条从下方依次 `rise`。
- **音效**：whoosh 进场；选项悬停 tick。

#### 镜头 9　选错了，立刻看到违反了哪条规定（35.0–40.0 秒，帧 1050–1200）
- **配音**：Make the wrong call, and InPlay shows exactly which policy was broken — word for word.
- **画面**：
  - 点击选项后画面压暗，右侧滑出 `PlayerVerdict` 的纸面判定卡：
    - 顶部 "● VIOLATION · 违规"；
    - 依据 "01·01 · 礼品与招待 / 基本原则"；
    - 引用线下的原文"员工不得索取任何礼品、招待或其他利益。"
  - 配合 "word for word"，原文被黄色高亮从左到右"划"出来。
  - 最后 0.8 秒闪切 `PlayerEnding`：结局场景图 + 右侧纸面卡片里的复盘和结局图鉴（带场景图缩略图）。
- **动效**：判定卡滑入 0.35 秒；高亮宽度动画 0.6 秒。
- **音效**：impact（判定出现）；sparkle（结局）。

### 第五幕 · 知识库（40–46 秒）

#### 镜头 10　制度文件 → 知识库（40.0–46.0 秒，帧 1200–1380）
- **配音**：Upload your handbook once. It becomes a knowledge base, so every verdict is grounded in your own source.
- **画面**（`Knowledge` 画板 + `08_knowledge.png`）：
  1. TXT 文件图标"员工商业行为准则.txt"飞进"上传 TXT"按钮。
  2. 四步处理进度依次完成：切分小节 → 建立索引 → 总结知识点 → 完成。
  3. 统计数字滚动到位："知识分类 5 · 知识点 18 · 硬性规定 8 · 原文小节 19"。
  4. 左侧目录逐行展开；右侧知识点卡片依次浮出，一条"硬性规定"用低饱和红色标出。
  5. 配合 "grounded in your own source"，点击"查看原文"，原文段落展开、对应句子高亮。
- **动效**：数字 count-up 0.8 秒；目录逐行 `rise`，间隔 3 帧；原文展开用高度动画。
- **音效**：whoosh（文件飞入）；tick ×4（四步完成）。

### 第六幕 · 看板报告与流量分析（46–56 秒）

#### 镜头 11　谁在哪一幕犹豫（46.0–51.0 秒，帧 1380–1530）
- **配音**：Once it's live, see where people hesitate, which paths they take, and where they drop out.
- **画面**（`DashStory` / `DashFlow` 画板 + `04_dashboard.png`）：
  1. 作品看板：带封面图的作品横幅，四个统计卡片数字滚动——游玩 14 · 玩家 14 · 完成率 86% · 中途离开 14%。
  2. **故事流向图动态生长（重点）**，三个点和配音的三个短语依次卡点：
     - "hesitate"：分岔点"第一个难题"被放大，浮出 "56% / 44% · 最难抉择"；
     - "which paths"：流量线从左到右流动生长，越多人走的线越粗、颜色越深；
     - "drop out"：流失最多的节点"正面交涉"出现红色小角标 "3"，弹出"流失 33%"。
  3. 下方带场景图的结局图鉴卡片依次翻出（各自的路 50% / 归途 25% / 出局 17% / 迷失 8%）。
- **动效**：流量线描边 + 粗细同时增长；镜头在分岔点推近 1.15 倍再拉回。
- **音效**：tick（数字滚动）；whoosh（流向生长）。

#### 镜头 12　培训报告 + 改进建议（51.0–56.0 秒，帧 1530–1680）
- **配音**：Reports pinpoint the rules your team keeps missing — and AI suggests the fix.
- **画面**（`DashReport` 画板 + `report.jpg` / `06_report1.png` / `07_report2.png`）：
  1. 知识点掌握度条形图从左向右生长；做对率低于 60% 的条变成低饱和红色（如"利益冲突 42%"），配合 "keeps missing" 轻微闪一下。
  2. 风险行为分布：合规 / 有风险 / 违规三段比例条依次填充。
  3. 配合 "AI suggests the fix"：光标点击粉蓝渐变的"生成分析"，带流体球的 AI 分析框里逐字写出一句建议（界面中文，字幕为英文）。
- **动效**：条形图每条错开 3 帧生长；AI 文字每字 1.5 帧。
- **音效**：click；sparkle（AI 结论出现）。

### 第七幕 · 收尾（56–60 秒）

#### 镜头 13　口号 + 品牌（56.0–60.0 秒，帧 1680–1800）
- **配音**：Stop training for the test. Start training for the moment. InPlay.
- **画面**：
  - 前面出现过的四个画面缩成四张小卡片：输入框、满是场景图的故事地图、游玩画面、报告。四张卡片向中心汇聚，合成首页那三张扇形剧照。
  - 剧照淡出后，中央留下 "In*Play*▶" 字标和英文口号 "Every scene, your call."（中文"每一幕，都由你决定"作为副标题）。
  - 字标下方淡入课程和团队信息（两行，小号灰字）：
    - "IBA6316 / MDS5370 · Group 6"
    - "Linhan Li · Yitong Guo · Yuntian Bao · Yijia Li · Kexin Wang · Xin Zhou · Yujia Fan"
  - 最下方一行更小的字："Stories co-created with AI · Sample data"。
- **动效**：汇聚 0.6 秒，带轻微惯性；字标出现后 0.3 秒淡入课程和团队信息；最后 1 秒全部保持静止。
- **音效**：whoosh → resolve，音乐在最后一帧收尾。

---

## 6. 时间轴总览

| 时间（秒） | 帧 | 镜头 | 产品内容 | 配音要点 |
|---|---|---|---|---|
| 0.0–4.0 | 0–120 | 1 痛点 | — | Read. Signed. Passed. |
| 4.0–7.5 | 120–225 | 2 转折 | 游玩画面预告 | will they get it right? |
| 7.5–10.0 | 225–300 | 3 品牌 | 首页 | Meet InPlay — AI-native |
| 10.0–14.0 | 300–420 | 4 场景 | 应用场景 | built for compliance training |
| 14.0–21.0 | 420–630 | 5 开场 + 角色生成 | 故事设计 | casts every character |
| 21.0–27.0 | 630–810 | 6 地图 + 场景生成 | 故事设计 | act by act / paints a scene |
| 27.0–30.0 | 810–900 | 7 修改 + 试玩 | 故事设计 | five minutes later |
| 30.0–35.0 | 900–1050 | 8 进入故事 | 游玩 | they live them |
| 35.0–40.0 | 1050–1200 | 9 判定 + 结局 | 游玩 | which policy was broken |
| 40.0–46.0 | 1200–1380 | 10 知识库 | 知识库 | grounded in your source |
| 46.0–51.0 | 1380–1530 | 11 看板流向 | 流量分析 | hesitate / paths / drop out |
| 51.0–56.0 | 1530–1680 | 12 培训报告 | 看板报告 | AI suggests the fix |
| 56.0–60.0 | 1680–1800 | 13 收尾 | 品牌 | Start training for the moment |

各部分时长：故事设计 16 秒、游玩 10 秒、知识库 6 秒、看板与报告 10 秒、应用场景 4 秒、开头和收尾 14 秒。

---

## 7. 呈现方式与统一规则

**界面动态化**
- 所有"操作"都有白色光标：移动用缓入缓出，点击时按钮缩小到 0.97 再回弹。
- 窗口内镜头运动只用推近（最大 1.15 倍）和平移，不旋转、不翻转。
- 关键词卡点：配音里的动作词（casts / act by act / paints / hesitate / drop out / fix）出现时，画面上对应的动作同时发生。

**生成内容（人物图、场景图）**
- 一律放真实生成的图片：角色用人物头像，场景用场景图，地图节点背景就是场景图。
- 不使用磨砂玻璃占位块、灰色骨架屏，也不做模糊到清晰的显影。
- 出现方式只用三种：
  - 发牌式滑入：人物头像；
  - 光带擦除揭开：场景图；
  - 翻牌：结局图鉴。
- 所有图片始终清晰。

**文字**
- 字幕：英文，底部居中，白色或深蓝墨色（依画面明暗），Inter 字体，44px，带浅色描边阴影；按配音分句显示，一次最多两行。
- 屏幕标题：每个产品模块出现时，左上角浮出英文小标题 + 中文主标题，停留 1.5 秒后淡出：
  - STORY DESIGN · 故事设计
  - PLAY · 游玩
  - KNOWLEDGE BASE · 知识库
  - ANALYTICS · 看板与报告
- 产品界面本身保持中文，不改。

**色彩**
- 浅色界面段：灰蓝底 + 白色磨砂窗口，主色深蓝墨 `#141b2d`。
- 游玩段：深色影院风，宋体片名和字幕。
- 数据里的红绿一律用低饱和色（`#c0625f` / `#4f9578`）。
- 粉蓝渐变只用在 AI 相关元素上：输入框边框、生成分析按钮、流体球。

**转场**
- 模块之间用"窗口内推拉"或"遮罩横扫"。
- 全片最多 3 次黑场：开头、进入游玩、收尾。

---

## 8. 声音设计

- **配音**：
  - 先用免费的微软 Edge 语音合成出样，英文女声 `en-US-AvaMultilingualNeural`（备选 `en-US-JennyNeural`），语速 +5%，不花钱。
  - 确认节奏后，可以换成真人英文录音。
  - 按镜头分 13 段生成，每段单独一个音频文件，按第 6 节时间轴对齐；如果某段读出来超时，优先删减形容词，不压缩停顿。
- **音乐**：`bgm.wav` 全程铺底；配音时压到 25%，只在结尾 "InPlay" 之后回到 60%。
- **音效**：只在操作点（点击、打勾、头像发牌、场景图揭开、判定出现、生成完成）出现，音量 0.5–0.8，避免和配音抢。

---

## 9. 制作说明（确认设计稿之后再做）

1. 用本地预览工具把第 3.1 节列出的 canvas 画板按 1920 宽渲染成高清 PNG，作为各镜头底图。
2. 从 `g15.jpg` 裁出 5 张人物头像；把场景图整理成一套（地图节点 13 张可以重复使用 7 张素材图）。
3. 在现有 Remotion 工程 `video source/` 里新建一个 60 秒的合成（原来 90 秒的 `MyComp` 不动），镜头写成 13 个组件。需要动的部分用代码按 v4 样式复刻，叠在底图上：
   - 输入框打字、头像发牌、地图展开与场景图揭开；
   - 判定卡、知识点列表；
   - 流向生长、条形图、AI 打字。
4. 字幕和配音用同一套时间码。
5. 导出 1920×1080 MP4（H.264，约 20–30 MB），文件名 `InPlay_Product_Intro_60s.mp4`，放在 `doc/pre/video/`。

---

## 10. 已确认的决定（2026-11-28）

- 配音：**英文女声**。
- 主打场景：**企业合规培训**，镜头 4 里单独占满画面；另外三个场景只快速带过。
- 结尾：加上 **课程和团队信息**（见镜头 13）。
- 字幕：**只用英文**。

- 结尾口号：**"Stop training for the test. Start training for the moment."**
- 配音：先用语音合成出样（`en-US-AvaMultilingualNeural`，免费），之后可以换真人录音。

---

## 11. 成片说明（v1 成片，2026-11-28）

- **成片**：`doc/pre/video/InPlay_Product_Intro.mp4`，1920×1080，30 fps，H.264 + AAC。
- **时长约 71 秒**：配音统一用 +15% 语速，比设计稿的 60 秒长一些。每个镜头的时长取"设计稿时长"和"配音长度 + 留白"中较大的那个，镜头顺序和内容不变。收尾镜头在念完后再停约 2 秒，留给课程和团队信息。
- **配音**：微软 Edge 语音合成，`en-US-AvaMultilingualNeural`，免费；每个镜头一段 MP3，放在 `video source/public/vo/`。
- **字幕**：按配音里每个词的时间切成短句，英文烧录在画面底部。
- **画面里的故事与图片**（v2 成片，按反馈修改）：
  - 主线故事换成社区作品《柜台风暴》，片中改名为务实的「柜面大额转账」：新入职柜员接待坚持大额转账的老人，属于柜面办理业务、反诈合规的场景。
  - 用到的都是这个故事真实生成的 4 位角色头像、9 张场景图，以及真实的开场、对白和选项。原来的《暗格之夜》素材已全部移除。
  - 故事地图按这个故事的真实结构显示 9 个节点（原来是 15 个）。
  - 知识库、判定卡和报告里的「示例银行柜面业务规范」条文，是为演示编写的示例内容，和故事配套；看板数字也是示例数据。画面右下角都标有 "Sample data"。
  - 开头的培训 PPT 改成内容密集的真实样式：章节标题、要点、图表、流程图、案例和小测。
  - 首页三张剧照分别取自三个不同的故事。
- **工程位置**：Remotion 工程 `video source/` 里的 `Intro` 合成（`src/intro/`）。原来 90 秒的 `MyComp` 没有改动。
- **重新生成**：
  1. 改了配音文字后，先运行 `python scripts/tts.py`：重新合成配音，并重排时间轴 `src/intro/timeline.json`。
  2. 再运行 `npx remotion render src/index.ts Intro ../InPlay_Product_Intro.mp4 --browser-executable="C:/Program Files/Google/Chrome/Application/chrome.exe"`。
  3. 如果想先看几帧，可以运行 `node scripts/stills.mjs 帧号…`，预览图输出到 `out/stills/`。
