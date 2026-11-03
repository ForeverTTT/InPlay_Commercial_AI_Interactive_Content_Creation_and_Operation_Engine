# InPlay 模型切换方案（OpenAI / OpenRouter）

> 2026-11-02 定稿。目标：所有接口不变，只改 `.env` 里的 `LLM_BACKEND` 就能在 OpenAI 和 OpenRouter 之间切换文字和图片模型；默认用 OpenAI，本地默认用真实模型（不再默认示例模式）。

## 1. 切换方法

```
LLM_BACKEND=openai        # openai（默认）/ openrouter
LLM_PROVIDER=real         # real：真实模型；fake：示例内容（pnpm dev --fake 也会强制示例模式）
IMAGE_PROVIDER=auto       # auto：跟着 LLM_BACKEND；也可以单独写 openai / openrouter / fake
```

改完重启 `pnpm dev`。文字和图片可以分开：例如 `LLM_BACKEND=openai` + `IMAGE_PROVIDER=openrouter`（文字用 OpenAI，图片继续用 Qwen）。

两家各自的配置并存，切换时不用删：

| | OpenAI | OpenRouter |
|---|---|---|
| Key | `OPENAI_API_KEY` | `OPENROUTER_API_KEY` |
| 地址 | `OPENAI_BASE_URL`（默认 https://api.openai.com/v1） | `OPENROUTER_BASE_URL` |
| 文字模型 | `OPENAI_MODEL_STRONG / MID / CHEAP / VISION` | `OPENROUTER_MODEL_*`（旧的 `LLM_MODEL_*` 仍有效） |
| 思考强度 | `OPENAI_REASONING_<ROLE>`、`OPENAI_REASONING_NODES` | `OPENROUTER_REASONING_*`（旧的 `LLM_REASONING_*` 仍有效） |
| 图片模型 | `OPENAI_IMAGE_MODEL_AVATAR`、`OPENAI_IMAGE_MODEL_SCENE`、`OPENAI_IMAGE_QUALITY` | `IMAGE_MODEL` |
| 生图并发默认 | 5（受账号等级的每分钟张数限制） | 16 |

Key 只写在 `.env`（已被 git 忽略），代码不读 `doc/openai_key.txt`。

## 2. 每个调用点用什么模型（OpenAI 默认值）

代码按 strong / mid / cheap 三个角色取模型，所以三个角色各对应一个模型即可，节点代码不用改。

| 调用点（角色） | 做什么 | 每个故事几次 | 模型 | 理由 |
|---|---|---|---|---|
| brief_composer（strong） | 设定：标题、梗概、角色提示、画风 | 1 | gpt-5.5，思考 none | 决定整个故事基调，次数少，质量优先 |
| plot_planner（strong） | 冲突、分幕、分支、结局 | 1 | gpt-5.5，思考 **low** | 路线过深是当前主要失败点，值得多想一点 |
| graph_builder（strong） | 按幕生成故事地图 | 3 | gpt-5.5，思考 **low** | 同上 |
| graph_repairer（strong） | 修结构错误 | 0–1 | gpt-5.5，思考 none | 改动小 |
| treatment_writer（strong） | 文字版完整故事 | 1 | gpt-5.5，思考 none | 作者直接阅读和修改，文笔要好 |
| cast_planner（mid） | 规划 3–5 个角色 | 1 | gpt-4.1 | 结构简单，速度最快 |
| character_writer ×N（mid） | 每个角色的设定 | 3–5，并行 | gpt-4.1 | 玩家看得到，中文文笔比 mini 好 |
| scene_writer ×N（mid） | 场景旁白、对白、选项 | 12–20，并行 | gpt-4.1 | 玩家读到的主要内容，token 最多；不思考，首字约 0.6 秒 |
| character_completer、intent_parser（mid） | 补全角色、抽取意图 | 1–2 | gpt-4.1 | 跟着 mid |
| 内容审核（cheap） | 关键词之后的模型判断 | 1–2 | gpt-4.1-mini | 简单判断，最便宜 |
| vision（P1，未启用） | 画面和头像一致性检查 | 0 | gpt-4.1-mini | 支持看图，备用 |
| 角色头像（3:4） | 每个角色一张 | 3–5 | gpt-image-1.5，medium | 没有种子，后续场景只能靠头像当参考图保持长相一致。原定的 gpt-image-1 在模型列表里有，但这个 Key 调用时返回"模型不存在"，改用实测可用的 gpt-image-1.5 |
| 场景图（16:9，最多 4 张参考头像） | 每个场景一张 | 12–22 | gpt-image-1-mini，medium | 数量多，价格约为 gpt-image-1 的五分之一 |

思考强度：`OPENAI_REASONING_STRONG=off`（对应 OpenAI 的 `reasoning_effort=none`），`OPENAI_REASONING_NODES=plot_planner=low,graph_builder=low` 按节点覆盖。gpt-4.1 系列不支持思考参数，代码自动不发。

没选的：gpt-5.4-mini / nano 首字约 2.5 秒，且 gpt-5.4-mini 在宽松 JSON 模式下出现过格式跑偏；gpt-6.x / gpt-5.6 能调用但没有可靠的价格和质量数据；gpt-4.1-nano 这个 Key 调不了（404）。

## 3. 成本估算（每个故事，粗估，以 OpenAI 官网价格为准）

- 文字约 0.4–0.5 美元：gpt-4.1 约 0.25–0.3（主要是场景写作）；gpt-5.5 价格未核实，按 gpt-5 估约 0.2。
- 图片约 0.5–0.6 美元：头像约 4 × 0.06（gpt-image-1.5 价格未核实），场景约 20 × 0.017（实测一张带参考图的场景 0.0165 美元）。
- 合计约 1 美元。原 OpenRouter 组合（DeepSeek + Qwen）约 0.6 美元。
- 省钱组合（只改 `.env`）：`OPENAI_MODEL_MID=gpt-4.1-mini`，`OPENAI_IMAGE_MODEL_AVATAR=gpt-image-1-mini`。

OpenAI 不在返回里给成本，代码按 `llm/cost.py` 里的价格表用 token 数计算后写入 `llm_calls` / `assets`；表里没有的模型（目前包括 gpt-image-1.5）记为 0，并在日志里提示一次。

## 6. 实测（2026-11-02，用项目代码按上面的默认配置各跑一次）

| 调用 | 模型 | 耗时 | 结果 |
|---|---|---|---|
| strong（plot_planner，思考 low） | gpt-5.5 | 5.4 秒 | 结构化输出正常 |
| mid（scene_writer） | gpt-4.1 | 1.5 秒 | 正常 |
| cheap（审核） | gpt-4.1-mini | 3.4 秒 | 正常 |
| 头像（3:4，无参考图） | gpt-image-1.5 | 15.3 秒 | 正常 |
| 场景（16:9，带 1 张参考头像，/images/edits） | gpt-image-1-mini | 19.8 秒 | 正常，人物和头像一致，0.0165 美元 |

## 4. 实现方式（接口不变、代码复用）

不变的接口：前端、全部 HTTP API、数据库表结构、引擎端口（`StructuredCaller.call`、`ImageClient.generate`）、四个 Agent 系统的节点和提示词。

| 位置 | 做法 |
|---|---|
| `llm/router.py` | 新增 `backend` 和每个服务商一套配置（地址、Key、模型、思考强度、请求头、额外参数）。`request_options(role, node)` 返回这次请求要带的参数，`cost_usd(model, usage)` 返回成本。服务商差异只写在这里 |
| `llm/structured.py` | 流式、卡住检测、重试、JSON 校验、调用记录全部共用；只向 router 要参数和成本。OpenAI 拒绝某个可选参数（思考强度、temperature）时去掉后重试 |
| `llm/cost.py` | 新增 OpenAI 文字和生图的价格表 |
| `tools/image.py` | 重试、退避、额度判断、计时抽成基类 `_RetryingImageClient`，OpenRouter 和 OpenAI 两个子类只负责发请求和取图。OpenAI：无参考图用 `/images/generations`，有参考图用 `/images/edits`（上传头像）。`seed` 照常接收，OpenAI 不支持就忽略 |
| `errors.py` | `is_quota_error` 增加 OpenAI 的 429 `insufficient_quota`；普通 429 限流仍然退避重试 |
| `apps/api/app/core/config.py` | 读取 `OPENAI_` 开头的环境变量 |
| `scripts/` | 启动检查按服务商要求对应的 Key；`pnpm dev` 启动时校验 Key（OpenAI 用只读的模型列表接口，不花钱） |

画面比例：OpenAI 只出 1536×1024 和 1024×1536，存库时原有的 `to_webp` 会居中裁成 16:9 和 3:4，前端不用改。

## 5. 和 OpenRouter 组合相比的差别

- OpenAI 生图没有种子：人物一致性只靠参考头像（`/images/edits`）。
- 生图更慢（单张约 20–60 秒），默认并发 5；账号等级高可以调大 `IMAGE_MAX_CONCURRENCY`。
- gpt-image 系列需要在 OpenAI 后台完成组织验证才能调用。
- 额度用完时任务立刻停止，提示"模型额度用完了"。
