# InPlay 答辩 PPT · 制作规范（供 AI 重建使用）

本文件是一份完整的制作说明书：按本规范可一比一重建 12 页英文答辩 PPT。
画布 16:9（960×540 设计稿基准）。语言：英文。品牌：InPlay（"In" 黑色 + "Play" 粉色）。

---

## 一、全局视觉规范

### 配色（十六进制）

| 用途 | 色值 |
|---|---|
| 主色粉（粉条、标题重点、粉色卡题） | `#D95788` |
| 金色（编号、强调、徽章） | `#B68936` |
| 正文黑 | `#111111` |
| 正文灰 | `#666666` |
| 卡片底色 | `#F6F6F6` |
| 卡片描边 | `#E4E4E4`（1.2px） |
| 浅粉底 | `#FBE9F1` |
| 浅金底 | `#F7EEDD` |
| 页面背景 | `#FFFFFF`（封面为白→浅粉→浅金渐变） |

### 母版元素（每页重复出现的装饰，放在母版）

- 顶部通栏粉条：高 8.6px，铺满顶部，主色粉 `#D95788`（封面页隐藏）。
- 右上角 Logo：文字 "InPlay"，"In" `#111111`、`Play` `#D95788`，加粗，约 20px，右对齐（封面页隐藏，封面有自己的大 logo）。
- 左下角页脚：小字 "InPlay · Group 6"，9px，灰色（封面页隐藏）。
- 右下角页码：9px 灰色，自动编号（封面页保留自己的 "01"）。
- 标题占位符：左上，约 25px 加粗 `#111111`；副标题占位符：标题下方，16px `#666666`。

### 组件规范

- 卡片：圆角矩形，底色 `#F6F6F6`，描边 `#E4E4E4` 1.2px，内边距约 25px。
- 金色大编号（01/02/03）：24px 加粗 `#B68936`。
- 粉色卡片标题：16px 加粗 `#D95788`（全部统一 16px，不要更大）。
- 黑体小节标签：14px 加粗 `#111111`。
- 正文：12–15px `#666666`，行高 1.3–1.35。
- 图片：**一律完整显示原图（contain），禁止裁切**；画框按图片原始宽高比设置；图片加圆角（roundRect）和浅灰描边。
- 徽章（"45 s clip"）：浅金底胶囊形，小字金色加粗。

---

## 二、逐页制作说明

### 第 1 页 · 封面

**布局**：隐藏母版装饰。左侧文字区（左对齐，x≈50 起）：大 Logo "InPlay" 26px 加粗（双色）→ 金色小字 "GROUP 6 · IBA6316 / MDS5370" → 大标题两行 → 介绍文字 → 粉色胶囊标签。右侧：产品首页截图一张（圆角带粉色阴影）。
**文案**：
- 主标题（大字，"measured." 用粉色）：Every scene, every choice, measured.
- 介绍：InPlay turns a one-line brief into an illustrated branching story that employees play, and turns every choice into training evidence for the organisation.
- 胶囊标签：Final Presentation · Fall 2026
- 图注（截图下方，灰色小字）：Authors write the brief. AI builds the story. Players decide the ending.
**图片**：InPlay 产品首页截图（深色界面，含 "INPLAY 都由你决定"），横版约 1440×820，完整显示。

### 第 2 页 · The Problem（三栏卡片）

**布局**：母版标准标题。三列等宽卡片（金色编号 + 粉色卡题 + 黑色小节标签 + 灰色正文）。
**标题/副标题**：The Problem / Corporate training records attendance, not decisions
**卡片一**：
- 编号 01；卡题：Exposure is not capability；标签：Completion is not competence
- 正文：E-learning tracks completion rates; handbooks count distributed copies. Neither can verify judgement under pressure. An employee can recite the gift policy and still freeze at the supplier dinner.
**卡片二**：
- 编号 02；卡题：Judgement is context-dependent；标签：Same payment, different risk
- 正文：An RMB 80,000 payment changes meaning at month-end close, from a new supplier, under managerial pressure. Fixed scripts and static quiz banks cannot capture these layered combinations.
**卡片三**：
- 编号 03；卡题：Interactive content is too slow to build；标签：Weeks of work, then no data
- 正文：A branching scenario needs writers and developers working for weeks, and every customisation means a rewrite. After publication, nobody sees which choice learners actually made.

### 第 3 页 · Two Application Cases（左右双大卡）

**布局**：母版标准标题。左右两张大卡，每卡：金色 "CASE A/C" 小标签 → 粉色卡题 → 黑色小节标签 → 灰色正文（4 条短句列表）→ 底部灰色小字底注。页面底部一条粉色通栏胶囊（浅粉底，粉色加粗居中文字）。
**标题/副标题**：Two Application Cases / One engine, two value streams
**左卡**：
- 标签：CASE A；卡题：Corporate Compliance and Business Ethics；小节：Multinational banks · HSBC-inspired prototype
- 正文：Four dilemmas new bank employees actually face:
  - An expensive gift offered mid-negotiation
  - Favours traded for confidential client data
  - A relative owns a supplier under evaluation
  - A senior colleague submits irregular approvals
- 底注：Grounded in public codes of conduct and FCPA and UK Bribery Act guidance; wrong picks compound.
**右卡**：
- 标签：CASE C；卡题：Procurement and Finance Training；小节：48 hours before month-end close
- 正文：Four requests reach a new payable clerk on a Friday afternoon:
  - An invoice with a slightly inflated amount
  - A supplier asking to change its bank account
  - An order split in two, below the approval limit
  - Pressure to pay before the weekend
- 底注：Grounded in COSO, ACFE and ISO 37001 and 37301, with fully synthetic vendor and invoice data.
**底部胶囊**：Same engine — the two cases differ only in the brief, the knowledge base and the mandatory control points.
**注意**：卡题统一 16px 且必须收在卡片内，不换行。

### 第 4 页 · Meet InPlay（顶部步骤条 + 左图右列表）

**布局**：母版标准标题。顶部一排 5 个圆角步骤块（前 4 个浅粉底、最后 1 个粉色实底白字）。左侧大图 + 图注；右侧 4 行界面说明（黑体词 + 灰色说明）；底部金色加粗小字一行。
**标题/副标题**：Meet InPlay / One identity, four interfaces, five steps
**步骤条**（标题 + 小字）：
1. Idea — one line of intent
2. Cast — characters, locked on confirm
3. Story map — branching DAG, validated
4. Visuals — consistent scene images
5. Publish and play — community or private link
**左图**：故事地图界面截图（深色，节点连线图），横版约 1440×900，完整显示。图注：The story map is at once the editor, the runtime script and the analytics surface.
**右列四项**（黑体词 + 说明）：
- Lobby — a single input box for ideas, plus the community story wall
- Workshop — the full-screen story map: drag nodes, add options, ask AI to continue
- Play — full-screen scenes, two to four choices per step, multiple endings
- Dashboard — branch-level analytics drawn directly onto the same map
**底部金句**：The author confirms cast and map before the pipeline advances — AI drafts, humans decide.

### 第 5 页 · Two Journeys, One Loop（双泳道流程）

**布局**：母版标准标题。上方一条 "AUTHOR" 泳道（粉色胶囊标签 + 说明小字），横排 5 张步骤卡，卡间用灰色 "›" 连接，最后一张粉色实底；下方一条 "EMPLOYEE" 泳道（浅金标签），同样 5 张卡，最后一张金色实底白字。底部浅粉色通栏圆角条（含 "↻" 图标 + 两行文字），最底一行居中灰色小字。
**标题/副标题**：Two Journeys, One Loop / What the author builds, what the employee plays
**AUTHOR 泳道**（标签旁小字：the compliance or HR colleague who owns the training content）：
1. Ground — upload policy docs, pick knowledge points
2. Ideate — one line of intent is enough
3. Generate — AI drafts cast, map and visuals
4. Confirm — two human gates: cast, then map
5. Publish — a private link for the team（粉色实底）
**EMPLOYEE 泳道**（标签旁小字：plays in the browser, no install, no account setup beyond the link）：
1. Open — the link lands on a cover and a role
2. Play — full-screen scenes, a continuing story
3. Decide — pick an option or type your own
4. Consequence — a wrong pick escalates, or fails out with the exact rule text
5. Debrief — the ending replays the rules you met（金色实底）
**底部浅粉条**（标题加粗 + 说明）：The loop closes. Every choice, typed answer and quit is logged per branch and drawn back onto the author map, so the next course revision starts from evidence.
**最底小字**：The author side runs the AI pipeline behind two human confirm gates. The employee side is pure playback, with zero model calls.

### 第 6 页 · The Dashboard（左图右三卡）

**布局**：母版标准标题。左侧竖长看板截图（深色）+ 图注；右侧三张灰底卡等距堆叠；底部一条粉色通栏胶囊（两行白色文字，第一行加粗）。
**标题/副标题**：The Dashboard / Reading behaviour straight off the story map
**左图**：看板界面长截图（深色数据面板：指标数字 + 分支分析图 + 结局预览），竖版约 1440×2140，完整显示（画框按 0.67 宽高比设置，居中）。图注：Branch analytics drawn directly onto the story map, current build.
**右卡一**：卡题 The map is the dashboard；正文：Edges carry the data: colour shows each option share, thickness shows headcount, red marks where people quit. Problem branches are visible without opening a single chart.
**右卡二**：卡题 Nine indicator groups per knowledge point；正文：Completion, per-branch choice share, escalation and fail-out rates, retry behaviour and free-text themes, all grouped by the knowledge points the author selected at the start.
**右卡三**：卡题 Three things a quiz cannot do；正文：It tests judgement inside a story rather than recall of a handbook. A wrong pick triggers teaching, escalation or a fail-out with the exact rule text. And it records the whole process, every detour included, instead of only a final score.
**底部粉胶囊**：From a 71 percent completion figure to 38 percent failed the callback rule.（加粗）/ A number the compliance team can act on.

### 第 7 页 · Live Demo, Two Stories（左右双案例卡）

**布局**：母版标准标题。左右两张灰底大卡。左卡：顶部横版截图（完整显示，画框按图比例，居中）+ "45 s clip" 徽章 + 卡题 + 说明 + 4 个话题标签（2×2 浅粉胶囊）。右卡：**竖版长截图**置左（完整显示，约 130×284 比例 0.46），右侧依次排卡题 + 说明 + 4 个标签竖排一列，"45 s clip" 徽章在卡片右上角。页面底部浅金通栏条 + 一行居中灰色小字。
**标题/副标题**：Live Demo, Two Stories / Business ethics and procurement compliance, both generated by the same pipeline
**左卡（Case A）**：
- 图：商业道德故事场景截图（暗调双人画面），横版约 1440×900，完整显示
- 徽章：45 s clip
- 卡题：Case A · Business Ethics
- 说明：A new joiner at a bank, in a setting inspired by real enforcement cases.
- 标签：Gifts and hospitality / Client information / Conflicts of interest / A colleague's misconduct
**右卡（Case C）**：
- 图：产品首页长截图（竖版 1440×3140，完整显示）
- 徽章：45 s clip
- 卡题：Case C · Procurement
- 说明：48 hours before month-end close, a new procurement officer faces pressure from every side.
- 标签：An abnormal invoice / A changed vendor account / Split purchase orders / Pressure to close the books
**底部浅金条**：Demo order:（加粗）play one dilemma › make the wrong choice › see the exact rule that was broken › open the dashboard.
**底部小字**：Screens shown are the current build of the two demo stories.

### 第 8 页 · System Architecture（左图右四卡）

**布局**：母版标准标题。左侧白底圆角画框放架构图（完整显示，contain）；右侧 4 张灰底卡等距堆叠；底部浅金通栏条一行。
**标题/副标题**：System Architecture / Four interfaces in front, a queue-backed pipeline behind
**左图**：系统部署架构图（前端/后端/工作队列/数据层，浅色线条图），约 2862×2750 近方形，完整显示。图注：Deployment view: browser, web tier, worker tier, data tier.
**右四卡**（粉色小标题 + 灰色正文）：
1. Next.js frontend — Four interfaces (Lobby, Workshop, Play, Dashboard). Generation progress streams to the browser over SSE.
2. FastAPI backend — REST endpoints for stories, generation runs and analytics. Owns validation and state transitions.
3. arq workers, two queues — A bulk queue for full story generation and a fast queue for interactive edits, so play never waits behind a build.
4. Redis + Supabase Postgres — Redis holds job state and pub/sub. Postgres is the system of record for stories, versions and play events.
**底部浅金条**：Writes land before events stream,（加粗）so the map on screen is always a saved map.

### 第 9 页 · The Agent Pipeline（左图右四卡）

**布局**：同第 8 页版式。
**标题/副标题**：The Agent Pipeline / How one line of intent becomes a playable, policy-true story
**左图**：Agent 流水线图（方块箭头流程图，浅色），约 2114×2032 近方形，完整显示。图注：Specialised agents, typed hand-offs, two human gates.
**右四卡**：
1. Typed contracts between agents — Every step passes Pydantic-validated JSON. A malformed payload fails loudly instead of corrupting the story.
2. Two human confirm gates — The pipeline pauses after the cast and again after the map. AI drafts, the author approves or edits.
3. Bounded repair, code first — Deterministic checks fix structure before any model retry. Repair is bounded, so a bad draft cannot loop forever.
4. Tiered model routing — Heavy models for plot architecture, lighter ones for polish. About ¥4–5 to build a story, zero model calls to play it.
**底部浅金条**：Retrieval anchors every scene in（加粗）the client's own policy documents.

### 第 10 页 · How We Evaluated It（三栏方法卡）

**布局**：母版标准标题。三张等宽灰底卡（金色编号 + 粉色卡题 + 灰色正文 + 金色大数字统计行）；底部浅粉通栏条一行居中。
**标题/副标题**：How We Evaluated It / Structure measured by code, meaning measured by people
**卡一**：编号 01；卡题 Run the real pipeline；正文：19 story ideas went through live models end to end. 15 completed; 4 were interrupted by quota. 96 automated engine, web and API tests passed on 31 October.；统计行：96/96 tests passing
**卡二**：编号 02；卡题 Check structure in code；正文：Every generated map is validated against scale targets: 12–20 nodes, 3–5 endings, 4–7 edges on every complete path. Deterministic repair runs before any model retry.；统计行：3 structural targets per map
**卡三**：编号 03；卡题 Score with human raters；正文：10 freshly generated stories, 2 independent raters, 4 dimensions on a 5-point Likert scale: narrative coherence, requirement coverage, branching quality, ending satisfaction.；统计行：80 individual ratings
**底部浅粉条**：Code answers（加粗）is the graph valid. People answer（加粗）is the story any good. We report both.

### 第 11 页 · Results, Including the Misses（左右对照）

**布局**：母版标准标题。左灰底卡（粉色标题 "What held up" + 4 组"金色加粗词 + 灰色说明"）；右灰底卡（金色标题 "What missed its target" + 4 组"粉色加粗词 + 灰色说明"）；底部粉色通栏胶囊两行白字。
**标题/副标题**：Results, Including the Misses / What held up under testing, and what is still off target
**左卡 What held up**：
- Structure — structurally valid maps rose from 12/15 to 15/15 after bounded repair.
- People — mean human score 4.18/5 across 80 ratings; requirement coverage highest at 4.40.
- Safety — the one high-risk prompt in the set was correctly rejected.
- Engineering — an 18-scene, 3-ending, 22-image story remains fully playable.
**右卡 What missed its target**：
- Route length — 8–11 edges per path against a 4–7 target, missed in all 15 runs.
- Coverage — lexical coverage 76 percent against a 90 percent goal.
- Speed and cost — 219 s and ¥1.15 of text per story, against 180 s and ¥0.50 targets.
- Consistency — narrative coherence lowest at 3.95, with the widest spread between raters. No external sponsor has validated value yet.
**底部粉胶囊**：Repair fixes structure, not complexity.（加粗）/ We are now benchmarking path-budget planning against conservative pruning.

### 第 12 页 · What We Take Away（三发现卡 + 两条通栏）

**布局**：母版标准标题。上方三张等宽灰底发现卡（金色小编号 + 粉色卡题 + 灰色正文）；中部浅粉通栏条两行；下部浅金通栏条一行。
**标题/副标题**：What We Take Away / Three findings, one business model, three next steps
**卡一**：01；Training fails at decisions；Employees usually know the rule. They fail at applying it under time pressure, in a social setting, with money on the line. The story is what creates that pressure in practice.
**卡二**：02；Controllable generation travels；The transferable contribution is control: agents evolve the plot, retrieval anchors it in the client's own policy documents, and a rule engine locks the red lines. One engine serves both ethics and procurement.
**卡三**：03；One engine, two values；Case A targets regulatory exposure: misconduct caught early, fines avoided. Case C targets money: erroneous payments, vendor-account fraud and split orders stopped before close.
**浅粉条**：Creation pays, play is free.（加粗）/ About ¥4–5 to generate a course; each play costs almost nothing. Priced per created story, with unlimited plays.
**浅金条**：Next:（加粗）one external reviewer outside the team, a controlled experiment against conventional e-learning, and measuring whether decisions change, not only whether scores improve.

---

## 三、内容口径（生成时必须遵守）

- 定位是**连贯剧情里的决策训练**，不是"出题/考试系统"；与考试的区别写在第 6 页右卡三。
- 两个案例：Case A = 商业道德与合规（银行场景，HSBC 风格原型）；Case C = 采购与财务合规。Case C 知识库内容为合成数据，对外表述用"知识库可替换为正式制度"，不要声称已接入正式合规库。
- 所有数字必须与本文件一致（10 月 31 日测试快照），不得自行新增或修改数字。
- 全文英文；第 8、9 页是系统实现（M6 负责），第 10、11 页是评估（M5 负责），其余按页分工。
