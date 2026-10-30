# InPlay 配置指南

> **2026-10-29 更新：身份方案已改为账号登录**（用户名 + 邮箱验证码 + 密码；没登录也能游玩社区故事）。详见 `InPlay_工程架构设计.md` 第 20 节。本文中"游客 ID / 不做登录 / `X-InPlay-User`"的描述以第 20 节为准。


> 写代码之前要准备好的所有外部服务、密钥和本地工具，以及每一项怎么拿到、怎么验证。配置项和项目根目录的 `.env.example` 一一对应。
>
> 对应文档：`InPlay_工程架构设计.md`（第 14 节环境变量和本地运行）。
>
> **MVP 只在本地预览，不做登录**：所有程序都跑在自己电脑上，用浏览器打开 `http://localhost:3000`；每个浏览器自动分配一个游客身份。不买服务器、不配域名、不用 Google 登录，**不需要 VPN**。
>
> 最后更新：2026-10-29

---

## 0. 总清单

| # | 要准备什么 | 填到哪里 | 状态 |
|---|---|---|---|
| 1 | 本地工具：Node、pnpm、Python、uv、Docker | 本机 | ✅ Linhan 的电脑已就绪 |
| 2 | Supabase 项目：**只用它的数据库**，需要两条数据库连接串 | `.env` | ✅ 已填写并连通（东京区域） |
| 3 | OpenRouter：充值、API Key | `.env` | ✅ 已填写，Key 可用（额度上限 10 美元） |
| 4 | Redis 密码 | `.env` | ✅ 已自动生成 |
| — | Google 登录 | — | **不做**（MVP 用游客身份） |
| — | Supabase 的登录、Storage | — | **不用**（国内网络访问不了 `*.supabase.co`，见第 2.3 节） |
| — | 服务器和域名 | — | **不做**（MVP 只在本地预览，见第 5 节） |

**用法**：根目录的 `.env` 已经由 `.env.example` 生成好。`.env` 已加入 `.gitignore`，不会提交到 GitHub。**不要把 Key 发在群聊或提交到仓库**；组员之间用私聊传 `.env` 文件。

---

## 1. 本地工具

Linhan 的电脑已经全部就绪：Node 22、pnpm 12、Python 3.12、uv、Docker（`redis:7-alpine` 镜像已下载）、git。

其他组员在自己电脑上需要：
1. 安装 Node 22、Python 3.12、[uv](https://docs.astral.sh/uv/)、Docker Desktop。
2. 安装 pnpm：
   ```bash
   npm install -g pnpm
   ```
3. 启动 Docker Desktop。本地开发只用它跑 Redis 和测试用的临时 Postgres。

验证：
```bash
pnpm --version
```
```bash
docker info
```

---

## 2. Supabase（只当数据库用）

### 2.1 已经做好的
- 项目：`InPlay`，区域 **ap-northeast-1（东京）**，Postgres 17。
- 所有组员共用这一个项目，开发和演示都连它。

### 2.2 `.env` 里真正会用到的两项
| 变量 | 是什么 | 在哪里找 |
|---|---|---|
| `DATABASE_URL` | Transaction pooler，端口 6543：worker 和脚本用（没有 15 个客户端的限制） | 项目顶部 **Connect** → Connection String → **Transaction pooler** |
| `DATABASE_URL_DIRECT` | Session pooler，端口 5432，worker 和迁移脚本用 | 同一个弹窗 → **Session pooler** |

- 用户名是 `postgres.<项目 ref>`，主机是 `aws-0-ap-northeast-1.pooler.supabase.com`。
- **不要用 Direct connection**（`db.<ref>.supabase.co`）：免费版只支持 IPv6，很多网络连不上。
- 密码里有特殊字符时，连接串里要做 URL 转义（现在的 `.env` 已经处理好）。

其他 Supabase 变量（`SUPABASE_URL`、两个 key、JWKS、JWT secret、访问令牌）**MVP 不使用**，`.env` 里保留着，以后接入账号登录时再用。

### 2.3 为什么只用数据库
在国内网络下测试过：
| 地址 | 用途 | 能否访问 |
|---|---|---|
| `aws-0-ap-northeast-1.pooler.supabase.com` | 数据库连接 | ✅ 能 |
| `api.supabase.com` | 管理接口 | ✅ 能 |
| `<ref>.supabase.co` | Supabase 的登录、Storage、前端接口 | ❌ 后端程序连不上（TLS 握手时连接被重置） |

所以：
- **不做登录**，每个浏览器自动分配游客 ID。
- **图片存进数据库**，由我们自己的后端接口 `/api/assets/{id}` 提供。
- 前端不连 Supabase 的任何东西。

这样开发和演示都不需要 VPN。

### 2.4 要注意
- **免费版闲置会暂停**：一段时间没有访问会被暂停。中期报告、咨询会、答辩前都要打开一次 Supabase 后台确认项目在线。
- **数据库 500 MB 上限**：图片也存在里面，每个故事约 2.6 MB，大约够 100–150 个故事。快满时在后台 Database → Usage 能看到。
- **大家共用一个库**：测试时创建的故事会出现在同一个社区里。演示前把测试故事设为"不公开"或删除。
- 自动化测试**不连这个线上库**，而是用 Docker 起一个临时 Postgres 17。

---

## 3. OpenRouter（大模型 + 生图 + 内容审核）

一个 Key 同时用于：文字生成（DeepSeek）、生图（Qwen Image）、内容审核（关键词 + 便宜模型判断）。

### 3.1 已经做好的
`OPENROUTER_API_KEY` 已填写并验证可用，额度上限 10 美元。不够时在 https://openrouter.ai 的 **Keys** 页面调高上限，在 **Credits** 页面充值。

### 3.2 默认模型（2026-10-29 在 OpenRouter 上查过价格和功能）
| 用途 | `.env` 变量 | 模型 | 价格（美元） |
|---|---|---|---|
| 强模型：设定合成、故事线规划、按幕生成、修复 | `LLM_MODEL_STRONG` | `deepseek/deepseek-v4-pro` | 输入约 0.95 / 百万 token，输出约 1.9 / 百万 token |
| 中档：角色、场景写作、补全 | `LLM_MODEL_MID` | `deepseek/deepseek-v4-pro` | 同强模型。实测关闭思考后输出约 55 token/秒，flash 只有约 28 token/秒；场景是按拓扑层一层层写的，用 flash 时整条故事线要 7–8 分钟，换成 pro 才能进 5 分钟 |
| 便宜：内容审核 | `LLM_MODEL_CHEAP` | `deepseek/deepseek-v4-flash` | 输入约 0.08–0.09，输出约 0.17–0.18 |
| 视觉（P1）：画面一致性检查 | `LLM_MODEL_VISION` | `qwen/qwen3-vl-30b-a3b-instruct` | 输入约 0.15，输出约 0.6 |
| 生图：头像和场景图 | `IMAGE_MODEL` | `qwen/qwen-image-2.1-turbo` | 约 0.0184 / 张；支持最多 4 张参考图、固定种子、3:4 和 16:9 |

**单故事成本估算**：文字约 0.1–0.15 美元，图片最多 26 张约 0.48 美元，合计约 0.6 美元 ≈ **4.5 元**，在"单故事 ≤ 5 元"的目标内。重绘另算。10 美元额度大约够生成 15 个完整故事。

### 3.3 要注意
- **同一个模型在不同服务商上，能力不一样**：有的服务商不支持结构化输出。代码里请求时会加 `provider.require_parameters = true`，只把请求发给支持的服务商。换模型前先在模型页面确认支持 `structured_outputs`。
- 生图接口返回的是 base64 图片，代码直接转成 webp 存进数据库；参考头像也从数据库读出来，转成 base64 传给生图接口。
- OpenRouter 在请求返回里给出每次调用的实际成本（美元），成本统计直接用它，按 `USD_CNY_RATE` 换算成人民币。
- 开发和写测试时用 `LLM_PROVIDER=fake`、`IMAGE_PROVIDER=fake`，不花钱。

---

## 4. Redis

本地开发用 Docker 跑一个 Redis，不需要注册任何服务。
1. `REDIS_PASSWORD` 和 `REDIS_URL` 已经自动生成好，不用改。其他组员可以用同样的值，也可以自己换一个。
2. 代码搭好后，`pnpm dev` 会自动启动 Redis 容器，不需要手动操作。
3. Redis 端口只绑定本机 `127.0.0.1:6379`，同一局域网的其他电脑连不上。

---

## 5. 服务器和域名：不做

MVP 只在本地预览，不买服务器、不配域名。代价和应对：
- 只有跑着 `pnpm dev` 的那台电脑能打开页面；演示时用第二个浏览器窗口（无痕模式，相当于另一个游客）模拟玩家。
- 中期报告模板要求"组外能打开的链接"：报告里改为附**演示视频**和本地运行说明。
- 如果之后老师坚持要链接，或者用户实验需要 100 名玩家，可以用 Cloudflare Tunnel 临时把本机开放成公网地址，或者正式部署（见工程架构设计 14.3）。公开之前要先接入账号登录，因为游客身份很容易被冒用。

---

## 6. 自检清单

- [x] `pnpm --version`、`docker info` 正常
- [x] `DATABASE_URL`、`DATABASE_URL_DIRECT` 都能连通
- [x] OpenRouter Key 可用，设了额度上限
- [x] 5 个模型 id 都存在，文字模型有支持结构化输出的服务商
- [x] Redis 密码已生成
- [ ] `git status` 里看不到 `.env`（写代码前再确认一次）

---

## 6. 验证码邮件（注册、找回密码）

注册和找回密码要给用户发 6 位验证码。`.env` 里：

| 变量 | 说明 |
|---|---|
| `EMAIL_PROVIDER` | `console`（默认）：不发邮件，验证码打印在后端日志里，开发模式下注册页会自动填入，适合本地开发和演示；`smtp`：真正发邮件 |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SSL` | QQ 邮箱 `smtp.qq.com` / `465` / `true`；163 邮箱 `smtp.163.com` / `465` / `true`；587 端口用 STARTTLS 时 `SMTP_SSL=false` |
| `SMTP_USER` / `SMTP_FROM` | 发件邮箱地址 |
| `SMTP_PASSWORD` | **SMTP 授权码**（不是邮箱登录密码） |
| `COOKIE_SECURE` | 本地 `false`；公网 HTTPS 部署时改为 `true` |

**QQ 邮箱拿授权码**：网页版 QQ 邮箱 → 设置 → 账号与安全（或"账户"）→ 开启"POP3/SMTP 服务"→ 按提示用手机发短信验证 → 得到 16 位授权码，填进 `SMTP_PASSWORD`。
**163 邮箱**：设置 → POP3/SMTP/IMAP → 开启 SMTP 服务 → 新增授权密码。

填好后运行 `pnpm check-env --online`，会检查邮件服务器能否连通；再在注册页发一次验证码确认能收到（注意查看垃圾邮件箱）。
