# InPlay 数据库设计

> **2026-10-29 更新：身份方案已改为账号登录**（用户名 + 邮箱验证码 + 密码；没登录也能游玩社区故事）。详见 `InPlay_工程架构设计.md` 第 20 节。本文中"游客 ID / 不做登录 / `X-InPlay-User`"的描述以第 20 节为准。


> 对应文档：`InPlay_MVP方案.md`（功能和接口）、`InPlay_Agent架构方案.md`（生成引擎）、`InPlay_界面设计.md`（界面）、`InPlay_工程架构设计.md`（代码结构、repo 类、迁移文件划分）。本文件是数据层的唯一依据，**取代 MVP 方案第 8 节"数据模型"**。
>
> 最后更新：2026-10-28

---

## 目录

1. [总体设计](#1-总体设计)
2. [设计原则](#2-设计原则)
3. [表的全景](#3-表的全景)
4. [枚举类型](#4-枚举类型)
5. [用户](#5-用户)
6. [创作：故事、产物、角色、故事地图](#6-创作故事产物角色故事地图)
7. [生成任务和成本](#7-生成任务和成本)
8. [发布和分享](#8-发布和分享)
9. [游玩和埋点](#9-游玩和埋点)
10. [统计和数据飞轮](#10-统计和数据飞轮)
11. [约束、触发器和业务规则的分工](#11-约束触发器和业务规则的分工)
12. [行级安全（RLS）](#12-行级安全rls)
13. [图片存储（存在数据库里）](#13-图片存储存在数据库里)
14. [指标的计算口径（SQL）](#14-指标的计算口径sql)
15. [定时任务](#15-定时任务)
16. [Redis 设计](#16-redis-设计)
17. [连接、迁移和运维](#17-连接迁移和运维)
18. [分期](#18-分期)

---

## 1. 总体设计

| 组件 | 选型 | 负责什么 |
|---|---|---|
| **主数据库** | Supabase（托管 PostgreSQL 17，东京区域），**只当数据库用** | 所有业务数据、发布快照、游玩事件、统计，以及头像和场景图本身；唯一的数据来源 |
| **身份** | 账号登录 | `profiles.kind` 区分注册用户 / 访客 / 系统账号；注册用户用户名 + 邮箱验证码 + 密码；会话在 `auth_sessions`，验证码在 `email_codes`（迁移 0007）。不用 Supabase Auth |
| **图片** | 存在 `assets` 表里（webp 二进制） | 后端接口 `/api/assets/{id}` 提供；不用 Supabase Storage（见第 13 节） |
| **定时任务** | worker 里的 arq cron | 流失判定、任务对账、每日汇总、社区排序、改进提示（见第 15 节）；不用 pg_cron |
| **Redis** | Redis 7，**不做持久化**，在本机用 Docker 运行（端口只绑定 127.0.0.1） | P0 做 3 件事：生成事件流、任务队列、分布式锁；P1 再加逐字流式输出和限流（见第 16 节） |

**访问路径**
- **FastAPI 和 worker**：用数据库连接串（`postgres` 用户）直接连数据库，所有读写都经过它们。
- **前端**：**不直连 Supabase 的任何东西**，所有数据和图片都经过后端接口。
- **运行方式**：MVP 只在本地运行。Next.js、FastAPI、worker 在本机运行，Redis 用 Docker；Next.js 把同域的 `/api` 代理到 FastAPI。不部署公网。
- **为什么只用数据库**：国内网络访问不了 `<ref>.supabase.co`（Supabase 的登录、Storage、前端接口都走这个域名，TLS 握手时连接被重置），但能访问数据库连接地址 `*.pooler.supabase.com` 和管理接口 `api.supabase.com`。只用数据库，开发和演示都不需要 VPN。

---

## 2. 设计原则

1. **Postgres 是唯一的数据来源**。Redis 里只有"通知"和"临时状态"，丢了不影响数据。worker 一律**先写 Postgres，再写 Redis**。
2. **草稿和发布分开存**。草稿存在 `nodes` / `edges` 表里，方便逐条编辑和流式写入；发布时把整张图冻结成 `story_versions.graph_json`，不可变。**所有统计都挂在版本上**。
3. **Agent 产物要有版本**。`story_briefs`、`plot_outlines` 按版本追加，不覆盖；下游记录自己用的是哪个版本。
4. **ID 由数据库生成**，不由大模型生成。大模型输出的临时 `key` 存在 `key` 字段里，用于和 agent 输出对应。
5. **业务规则在应用层，数据库只做兜底**。DAG、出边 2–4 条等规则在 `graph_rules.py` 里校验；数据库负责外键、唯一性、简单检查和"角色锁定"这类关键保护。
6. **能用 Postgres 做的，不放 Redis**。课程规模下，事件写入、去重、流失判定、统计查询都直接用 Postgres。
7. **控制体积**。图片转成 webp、限制尺寸；Redis 不写盘；原始事件只保留必要字段。

---

## 3. 表的全景

```
profiles（游客）
     │
     └──1:N── stories ──┬──1:N── story_briefs           （意图理解的产物）
                         ├──1:N── plot_outlines          （故事线架构的产物）
                         ├──1:N── story_messages         （想法、追问、叙述者对话）
                         ├──1:N── characters ──── assets（头像）
                         ├──1:N── nodes ───────── assets（场景图）
                         ├──1:N── edges（from_node → to_node）
                         ├──1:N── generation_jobs ──1:N── llm_calls
                         ├──1:N── story_versions（发布快照）──┬──1:N── play_sessions（只有正式游玩）──1:N── play_events
                         │                                   ├──1:N── story_stats_daily / node_stats_daily / edge_stats_daily
                         │                                   ├──1:N── path_stats / improvement_hints
                         │                                   └──1:1── story_features（P2）
                         ├──1:N── share_links
                         └──1:1── community_scores

全局：generation_defaults（P2）、content_reports（P2）
LangGraph 自动建表（P1，可选）：langgraph.checkpoints / checkpoint_blobs / checkpoint_writes / checkpoint_migrations
```

| 分组 | 表 | 期 |
|---|---|---|
| 用户 | `profiles` | P0 |
| 创作 | `stories` `story_briefs` `plot_outlines` `story_messages` `characters` `nodes` `edges` `assets` | P0 |
| 生成 | `generation_jobs` `llm_calls` | P0 |
| 发布 | `story_versions` | P0 |
| | `share_links` | P1 |
| 游玩 | `play_sessions` `play_events` | P0 |
| 统计 | `story_stats_daily` `node_stats_daily` `edge_stats_daily` `path_stats` `improvement_hints` `community_scores` | P1 |
| 数据飞轮 | `story_features` `generation_defaults` | P2 |
| 审核 | `content_reports` | P2 |

---

## 4. 枚举类型

```sql
create type story_stage as enum (
  'idea', 'characters', 'characters_locked', 'storyline',
  'storyline_confirmed', 'rendered', 'published'
);
create type visibility      as enum ('public', 'unlisted', 'delisted');   -- 公开到社区 / 不公开（只能通过链接）/ 下架
create type message_role    as enum ('user', 'narrator');
create type message_kind    as enum ('idea', 'clarify_question', 'clarify_answer', 'edit_request', 'note');
create type narrative_fn    as enum ('protagonist', 'ally', 'antagonist', 'mentor', 'foil', 'other');
create type ending_type     as enum ('good', 'neutral', 'bad');
create type content_status  as enum ('empty', 'writing', 'ready', 'failed');
create type image_status    as enum ('none', 'dirty', 'rendering', 'ready', 'failed');
create type item_source     as enum ('ai', 'user');
create type asset_owner     as enum ('character', 'node');   -- 封面不单独生成，直接用某个节点的场景图
create type asset_status    as enum ('pending', 'ready', 'failed');
create type job_system      as enum ('intent_characters', 'storyline', 'visual',            -- 整体任务（bulk 队列）
                                     'complete_character', 'avatar', 'fill_node', 'render_node'); -- 单体任务（fast 队列）
create type job_status      as enum ('queued', 'running', 'done', 'failed', 'cancelled');
create type call_kind       as enum ('llm', 'image', 'moderation');
create type play_source     as enum ('community', 'link', 'direct');
create type session_status  as enum ('playing', 'completed', 'abandoned', 'dropped');
-- completed：到达结局；abandoned：点了"再玩一次 / 重新开始"；dropped：30 分钟没有新事件
create type event_type      as enum ('session_start', 'node_enter', 'choice', 'node_exit',
                                     'ending_reach', 'heartbeat');
create type target_kind     as enum ('node', 'edge', 'story');
create type hint_severity   as enum ('info', 'warn', 'critical');
```

---

## 5. 用户

`profiles` 存三种身份（`kind`）：`user` 注册用户（有用户名、邮箱、密码哈希）、`guest` 没登录的游玩访客、`system` 示范故事作者。登录相关的列和表见迁移 `0007_auth.sql` 和工程架构设计第 20 节。

```sql
create table profiles (
  id            uuid primary key,              -- 浏览器生成的游客 ID（uuid v4）
  nickname      text not null,                 -- 默认"旅人 + 4 位数字"，可以在"我的"侧栏修改
  is_system     boolean not null default false, -- 示范故事挂在一个系统游客名下
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
```
- 后端收到带 `X-InPlay-User` 的请求时，如果这个 ID 还不存在，就 `insert … on conflict do nothing` 建一行（不需要单独的注册接口）。
- 游客 ID 必须是合法的 uuid v4，否则返回 401。
- **没有密码，知道游客 ID 就等于拥有这个身份**。MVP 只在本地预览，可以接受；以后接入账号登录时，把游客的作品迁到正式账号下。

---

## 6. 创作：故事、产物、角色、故事地图

### 6.1 `stories` 故事
```sql
create table stories (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              uuid not null references profiles(id) on delete cascade,
  idea                  text not null,                        -- 大厅输入的原始想法
  title                 text,                                 -- 和最新 StoryBrief 同步，供列表和社区使用
  logline               text,
  stage                 story_stage not null default 'idea',  -- 只往前走，表示到达过的最远一步
  revision              integer not null default 0,           -- 草稿图修订号，乐观锁
  current_brief_version integer,
  characters_locked_at  timestamptz,                          -- 不为空表示角色已锁定
  current_version_id    uuid,                                 -- 当前发布版本，外键见 8.1
  visibility            visibility not null default 'public', -- 唯一的可见性字段，随时可改，不需要发布新版本
  last_step             text,                                 -- 工坊里上次停留的步骤，用于"回到上次的位置"
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  deleted_at            timestamptz                           -- 软删除
);
create index on stories (owner_id, updated_at desc) where deleted_at is null;
```

### 6.2 `story_briefs` 意图理解的产物
```sql
create table story_briefs (
  id          uuid primary key default gen_random_uuid(),
  story_id    uuid not null references stories(id) on delete cascade,
  version     integer not null,
  brief       jsonb not null,               -- StoryBrief 的完整内容（见 Agent 架构方案第 2 节）
  source      item_source not null default 'ai',   -- 用户在设定卡里修改后，存成 source = 'user' 的新版本
  hash        text not null,
  created_at  timestamptz not null default now(),
  unique (story_id, version)
);
```

### 6.3 `plot_outlines` 故事线架构的产物
```sql
create table plot_outlines (
  id             uuid primary key default gen_random_uuid(),
  story_id       uuid not null references stories(id) on delete cascade,
  version        integer not null,
  brief_version  integer not null,          -- 基于哪个版本的 StoryBrief
  outline        jsonb not null,            -- PlotOutline
  created_at     timestamptz not null default now(),
  unique (story_id, version)
);
```

### 6.4 `story_messages` 想法、追问和叙述者对话
```sql
create table story_messages (
  id          bigint generated always as identity primary key,
  story_id    uuid not null references stories(id) on delete cascade,
  role        message_role not null,
  kind        message_kind not null,
  content     text not null,
  payload     jsonb,                        -- 例如追问的默认答案、编辑请求影响的节点
  created_at  timestamptz not null default now()
);
create index on story_messages (story_id, id);
```

### 6.5 `characters` 角色
```sql
create table characters (
  id                  uuid primary key default gen_random_uuid(),
  story_id            uuid not null references stories(id) on delete cascade,
  key                 text not null,              -- agent 输出的临时 key
  name                text not null,
  role                text not null,              -- 身份
  narrative_function  narrative_fn not null default 'other',
  personality         text[] not null default '{}',
  motivation          text,
  secret              text,
  speech_style        text,
  relationships       jsonb not null default '[]',  -- [{target_id: 角色 uuid, relation}]
  bio                 text,
  appearance          text,                       -- 外貌描述，用于生成头像
  is_user_created     boolean not null default false,
  sort_order          integer not null default 0,
  avatar_asset_id     uuid,                       -- 外键见 6.8
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (story_id, key)
);
create index on characters (story_id, sort_order);
```
**锁定保护**：触发器检查所属故事的 `characters_locked_at`，不为空时拒绝对 `characters` 的插入、修改和删除（见第 11 节）。
**数量和关系**：每个故事 2–6 个角色，由 API 检查；删除角色时，API 在同一个事务里清理其他角色 `relationships` 中指向它的条目。

### 6.6 `nodes` 故事地图的节点（草稿）
```sql
create table nodes (
  id              uuid primary key default gen_random_uuid(),
  story_id        uuid not null references stories(id) on delete cascade,
  key             text not null,
  title           text not null,
  summary         text,                          -- 骨架阶段的摘要
  act_ref         text,                          -- 所在幕
  beat_ref        text,
  narration       text,                          -- 场景描述
  lines           jsonb not null default '[]',   -- [{speaker: character_id | null, text}]
  character_ids   uuid[] not null default '{}',  -- 出场角色
  mood            text,
  choice_setup    text,
  visual_brief    jsonb,                         -- 交给画面系统
  is_start        boolean not null default false,
  is_ending       boolean not null default false,
  ending_type     ending_type,
  content_status  content_status not null default 'empty',
  image_status    image_status not null default 'none',  -- narration / character_ids / visual_brief 变化或新增节点 → dirty
  image_asset_id  uuid,                          -- 外键见 6.8
  source          item_source not null default 'ai',
  pos_x           real,                          -- 用户拖动后的位置；为空时前端自动布局
  pos_y           real,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (story_id, key),
  check (is_ending or ending_type is null)
);
create unique index one_start_per_story on nodes (story_id) where is_start;
create index on nodes (story_id);
```

### 6.7 `edges` 故事地图的边（选项，草稿）
```sql
create table edges (
  id          uuid primary key default gen_random_uuid(),
  story_id    uuid not null references stories(id) on delete cascade,
  key         text not null,
  from_node   uuid not null references nodes(id) on delete cascade,
  to_node     uuid not null references nodes(id) on delete cascade,
  label       text not null,                 -- 选项文字
  sort_order  integer not null default 0,
  source      item_source not null default 'ai',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (story_id, key),
  unique (from_node, to_node),
  check (from_node <> to_node)
);
create index on edges (story_id);
create index on edges (from_node);
create index on edges (to_node);
```

### 6.8 `assets` 图片资产
头像和场景图都可以重绘，所以单独建表，每次生成一条记录，`characters` / `nodes` 指向当前使用的那一条。封面不单独生成：`story_versions.cover_asset_id` 指向作者选中的那个节点的场景图。

```sql
create table assets (
  id             uuid primary key default gen_random_uuid(),
  story_id       uuid not null references stories(id) on delete cascade,
  owner_kind     asset_owner not null,
  owner_id       uuid not null,              -- character_id / node_id
  content_type   text not null default 'image/webp',
  data           bytea,                      -- 图片本身（webp）；生成中为空
  prompt         text,
  ref_asset_ids  uuid[] not null default '{}',  -- 生成时用的参考图（角色头像）
  seed           bigint,
  provider       text,
  model          text,
  width          integer,
  height         integer,
  bytes          integer,
  status         asset_status not null default 'pending',
  cost_cents     integer not null default 0,
  created_at     timestamptz not null default now()
);
create index on assets (owner_kind, owner_id, created_at desc);
-- 图片地址不存库，统一由 id 拼出：/api/assets/{id}

alter table characters add foreign key (avatar_asset_id) references assets(id) on delete set null;
alter table nodes      add foreign key (image_asset_id)  references assets(id) on delete set null;
```

---

## 7. 生成任务和成本

### 7.1 `generation_jobs` 生成任务
```sql
create table generation_jobs (
  id           uuid primary key default gen_random_uuid(),
  story_id     uuid not null references stories(id) on delete cascade,
  system       job_system not null,
  target_id    uuid,                          -- 单节点或单角色任务的对象
  status       job_status not null default 'queued',
  params       jsonb not null default '{}',   -- 任务参数，例如 {"only": "characters"}、{"node_id": ..., "instruction": ...}
  progress     jsonb not null default '{}',   -- {done: 12, total: 18, step: "graph_builder"}
  thread_id    text,                          -- P1 起 checkpointer 使用，等于 job_id
  heartbeat_at timestamptz,                   -- worker 每 30 秒更新一次；reconcile_jobs 用它判断任务是否卡死
  attempts     integer not null default 0,
  error        text,
  cost_cents   integer not null default 0,
  created_by   uuid references profiles(id),
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  finished_at  timestamptz,
  updated_at   timestamptz not null default now()
);
create index on generation_jobs (story_id, created_at desc);
create index on generation_jobs (status, updated_at) where status in ('queued', 'running');

-- 同一个故事同时最多只有一个整体任务在排队或运行
create unique index one_bulk_job_per_story on generation_jobs (story_id)
  where status in ('queued', 'running')
    and system in ('intent_characters', 'storyline', 'visual');

-- 同一个节点或角色同时最多只有一个单体任务
create unique index one_job_per_target on generation_jobs (target_id)
  where status in ('queued', 'running') and target_id is not null;
```

### 7.2 `llm_calls` 每次模型调用
用于评估中的"单故事成本"和每个 agent 的耗时分析。
```sql
create table llm_calls (
  id           bigint generated always as identity primary key,
  job_id       uuid references generation_jobs(id) on delete set null,
  story_id     uuid references stories(id) on delete set null,
  agent_node   text not null,              -- 例如 characters.cast_planner
  kind         call_kind not null,
  model        text not null,
  tokens_in    integer not null default 0,
  tokens_out   integer not null default 0,
  images       integer not null default 0,
  latency_ms   integer,
  cost_cents   integer not null default 0,
  ok           boolean not null default true,
  error        text,
  created_at   timestamptz not null default now()
);
create index on llm_calls (story_id, created_at);
create index on llm_calls (created_at);
```

### 7.3 LangGraph checkpoint（P1，可选）
P0 不用 checkpointer：每个阶段是一次独立的运行，产物和草稿都在业务表里，失败就整体重试。P1 如果要让失败的运行从最后一个成功的节点继续，再由 `PostgresSaver.setup()` 自动建表（`checkpoints`、`checkpoint_blobs`、`checkpoint_writes`、`checkpoint_migrations`），放在单独的 schema `langgraph` 下，`thread_id = job_id`；任务结束 7 天后由 `cleanup` 清理。

---

## 8. 发布和分享

### 8.1 `story_versions` 发布快照
```sql
create table story_versions (
  id               uuid primary key default gen_random_uuid(),
  story_id         uuid not null references stories(id) on delete cascade,
  version_no       integer not null,
  graph_json       jsonb not null,           -- 整张故事地图 + 角色 + 图片地址 + 节点坐标（格式见 MVP 方案第 9 节）
  title            text not null,
  logline          text,
  cover_asset_id   uuid references assets(id) on delete set null,
  cover_url        text,                     -- 冗余一份封面地址，社区接口不用再查 assets
  draft_revision   integer not null,         -- 发布时的 stories.revision；和当前草稿不一致就提示"有未发布的修改"
  publish_checks   jsonb not null,           -- 发布前检查的结果
  node_count       integer not null,
  ending_count     integer not null,
  is_current       boolean not null default true,
  published_at     timestamptz not null default now(),
  unique (story_id, version_no)
);
create unique index one_current_version on story_versions (story_id) where is_current;
create index on story_versions (published_at desc) where is_current;

alter table stories add foreign key (current_version_id) references story_versions(id) on delete set null;
```
- 快照里的节点和边沿用草稿的 uuid。没有被删除重建的节点，在各个版本里 id 相同，所以**版本对比可以按 id 直接对齐**。
- 发布新版本时，同一个事务里把旧版本的 `is_current` 改成 false。
- **可见性不存在版本里**，只看 `stories.visibility`：社区只列出 `public` 的故事；`unlisted` 只能通过链接进入；`delisted` 谁都不能玩。
- 正式游玩永远播放 `is_current` 的版本。

### 8.2 `share_links` 分享短链（P1）
P0 的分享链接就是 `/play/{storyId}?src=link`，不需要这张表。
```sql
create table share_links (
  code        text primary key,              -- 8 位随机字符
  story_id    uuid not null references stories(id) on delete cascade,
  created_by  uuid references profiles(id),
  created_at  timestamptz not null default now()
);
```

---

## 9. 游玩和埋点

### 9.1 `play_sessions` 一局
```sql
create table play_sessions (
  id                uuid primary key default gen_random_uuid(),
  story_id          uuid not null references stories(id) on delete cascade,
  story_version_id  uuid not null references story_versions(id) on delete cascade,
  player_id         uuid not null references profiles(id) on delete cascade,  -- 玩家的游客 ID
  source            play_source not null default 'direct',
  is_author         boolean not null default false,                    -- 作者自己玩的局
  status            session_status not null default 'playing',
  started_at        timestamptz not null default now(),
  last_event_at     timestamptz not null default now(),
  ended_at          timestamptz,
  last_node         uuid,                                              -- 最后到达的节点；流失时记在这里
  ending_node       uuid,
  path              uuid[] not null default '{}',                      -- 依次经过的节点
  nodes_visited     integer not null default 0,
  duration_ms       integer,
  parent_session_id uuid references play_sessions(id) on delete set null,  -- 回退局：从哪一局回退过来（0008）
  branch_node       uuid                                                   -- 回退局：回到的分岔节点（0008）
);
create index on play_sessions (story_version_id, started_at);
create index on play_sessions (player_id, started_at desc);
create index on play_sessions (status, last_event_at) where status = 'playing';
create index play_sessions_player_story on play_sessions (player_id, story_id) where status = 'completed';
create index play_sessions_story_ending on play_sessions (story_id, ending_node)
  where status = 'completed' and not is_author and parent_session_id is null;
```
- **只记录正式游玩**。试玩在浏览器里读取草稿播放，不写这张表，也不上报埋点。
- **统计口径**：只统计 `is_author = false` 的局，并且不统计回退局（`parent_session_id` 不为空）。
- **回退局**：结局页"回到上一个分岔点"开的新一局，`path` 从原来那一局截到分岔点。只用于玩家自己的进度（已解锁结局、我玩过的），作者看板、社区热度、结局占比都不算。
- **玩家**：`player_id`（游客 ID）。同一个人换浏览器会算成两个玩家。
- **一局怎么结束**：到达结局 → `completed`；"再玩一次 / 重新开始"时前端调用 `end {player_id, reason: restart}` → `abandoned`；30 分钟没有新事件 → `dropped`（由 `mark_dropped` 判定）。

### 9.2 `play_events` 埋点事件
```sql
create table play_events (
  event_id          uuid primary key,                -- 前端生成；主键冲突即重复上报，直接忽略
  session_id        uuid not null references play_sessions(id) on delete cascade,
  story_version_id  uuid not null,
  type              event_type not null,
  node_id           uuid,
  edge_id           uuid,
  seq               integer not null,                -- 同一局内的序号
  dwell_ms          integer,
  client_ts         timestamptz,
  server_ts         timestamptz not null default now()
);
create index on play_events (story_version_id, server_ts);
create index on play_events (session_id, seq);
create index on play_events (story_version_id, edge_id) where type = 'choice';
```
- **写入**：API 收到一批事件后，一次 `insert … on conflict (event_id) do nothing`，同时更新对应 `play_sessions` 的 `last_event_at`、`last_node`、`path`、`nodes_visited`。
- **体积**：每条约 150 字节；1 万局 × 30 条 ≈ 45 MB。`heartbeat` 事件不入库，只用来更新 `last_event_at`。
- **以后数据量变大**：按月分区，或者迁到专门的分析库。

### 9.3 我的游玩（视图）
```sql
create view user_endings as
select player_id, story_id, ending_node,
       min(ended_at) as first_reached_at, count(*) as times
from play_sessions
where status = 'completed'
group by player_id, story_id, ending_node;
```

---

## 10. 统计和数据飞轮

P0 阶段，数据看板直接用 SQL 从 `play_sessions` 和 `play_events` 实时计算（见第 14 节）。P1 起，每日任务把前一天的数据汇总到下面的表里，看板读"汇总表 + 今天的实时数据"。

```sql
create table story_stats_daily (
  story_version_id  uuid not null references story_versions(id) on delete cascade,
  date              date not null,
  plays             integer not null default 0,
  players           integer not null default 0,
  completions       integer not null default 0,
  abandons          integer not null default 0,     -- 完成率分母 = completions + abandons + drops
  drops             integer not null default 0,
  duration_sum_ms   bigint  not null default 0,
  nodes_sum         integer not null default 0,
  source_counts     jsonb   not null default '{}',   -- {community: 120, link: 40}
  ending_counts     jsonb   not null default '{}',   -- {node_id: count}
  primary key (story_version_id, date)
);

create table node_stats_daily (
  story_version_id  uuid not null references story_versions(id) on delete cascade,
  node_id           uuid not null,
  date              date not null,
  reaches           integer not null default 0,
  players           integer not null default 0,
  drops             integer not null default 0,
  dwell_median_ms   integer,
  dwell_count       integer not null default 0,
  primary key (story_version_id, node_id, date)
);

create table edge_stats_daily (
  story_version_id   uuid not null references story_versions(id) on delete cascade,
  edge_id            uuid not null,
  date               date not null,
  choices            integer not null default 0,
  players            integer not null default 0,
  dwell_median_ms    integer,              -- 选择前在起点节点的停留时长
  completions_after  integer not null default 0,
  drops_after        integer not null default 0,   -- 走过这条边后，在下一个节点流失
  primary key (story_version_id, edge_id, date)
);

create table path_stats (
  story_version_id  uuid not null references story_versions(id) on delete cascade,
  path_hash         text not null,
  path              uuid[] not null,
  ending_node       uuid,
  sessions          integer not null default 0,
  updated_at        timestamptz not null default now(),
  primary key (story_version_id, path_hash)
);

create table improvement_hints (
  id                uuid primary key default gen_random_uuid(),
  story_version_id  uuid not null references story_versions(id) on delete cascade,
  target_kind       target_kind not null,
  target_id         uuid,
  rule              text not null,             -- 例如 high_drop_rate、dominant_choice
  message           text not null,
  severity          hint_severity not null default 'info',
  metrics           jsonb not null default '{}',
  created_at        timestamptz not null default now()
);
create index on improvement_hints (story_version_id, created_at desc);

create table community_scores (
  story_id         uuid primary key references stories(id) on delete cascade,
  plays_total      integer not null default 0,
  plays_7d         integer not null default 0,
  completion_rate  real,
  hot_score        real not null default 0,    -- log(1 + plays_7d) × (0.5 + completion_rate) × e^(−发布天数/14)
                                               -- 至少 10 局才参与完成率排序
  updated_at       timestamptz not null default now()
);
create index on community_scores (hot_score desc);
```

**数据飞轮第三层（P2）**
```sql
create table story_features (
  story_version_id  uuid primary key references story_versions(id) on delete cascade,
  features          jsonb not null,     -- 节点数、深度、第一个选择的位置、结局数、平均出边数……
  plays             integer not null default 0,
  completion_rate   real,
  computed_at       timestamptz not null default now()
);

create table generation_defaults (
  key         text primary key,         -- 只有两个参数：storyline.node_count_range、storyline.first_choice_position；外加 storyline.writing_tips
  value       jsonb not null,
  evidence    jsonb not null default '{}',   -- 依据：样本数、相关性
  enabled     boolean not null default false, -- 已发布故事不到 20 个时只展示，不自动生效
  updated_at  timestamptz not null default now()
);
```

**审核（P2）**
```sql
create table content_reports (
  id           uuid primary key default gen_random_uuid(),
  story_id     uuid not null references stories(id) on delete cascade,
  reporter_id  uuid references profiles(id),
  reason       text not null,
  status       text not null default 'open',
  created_at   timestamptz not null default now()
);
```

---

## 11. 约束、触发器和业务规则的分工

| 规则 | 在哪里保证 |
|---|---|
| 外键完整、`(story_id, key)` 唯一、一个故事只有一个起点、边不能指向自己、两个节点之间只有一条边 | **数据库约束** |
| 角色锁定后不能修改 | **数据库触发器**（兜底）+ API 检查 |
| 确认角色前所有头像都已生成、角色数 2–6 | **API** 检查 |
| 同一个故事同时只有一个整体生成任务 | **数据库唯一索引** + Redis 锁 |
| 故事线生成期间不能编辑节点和边 | **API**：有 `storyline` 任务在排队或运行时，节点和边的写接口返回 423 |
| 只有一个当前发布版本 | **数据库唯一索引** |
| `updated_at` 自动更新 | **数据库触发器** |
| 草稿图修订号 `stories.revision` 自增 | API 在修改节点或边的同一个事务里 `update stories set revision = revision + 1 where id = $1 and revision = $2`；影响行数为 0 就返回冲突 |
| 错误：DAG、出边 2–4 条、至少 2 个结局、所有节点可达、没有死路、说话人必须是已锁定的角色；警告：节点 12–20、结局 3–5、深度 4–7 | **应用层**：`engine/tools/graph_rules.py`（前端有一份 TS 版本做实时提示） |
| 角色锁定后不能改基调和画风 | **API** 检查 |
| 确认故事线（没有结构错误，且每个节点 `content_status = ready`） | **应用层** |
| 发布前检查（结构规则 + 每个节点都有内容和图片 + 没有 `dirty` 的节点 + 内容安全） | **应用层**，结果存在 `story_versions.publish_checks` |

**角色锁定触发器**
```sql
create function forbid_locked_character_change() returns trigger as $$
begin
  if exists (select 1 from stories
             where id = coalesce(new.story_id, old.story_id)
               and characters_locked_at is not null) then
    raise exception 'characters are locked for story %', coalesce(new.story_id, old.story_id);
  end if;
  return coalesce(new, old);
end $$ language plpgsql;

create trigger characters_lock_guard
before insert or update or delete on characters
for each row execute function forbid_locked_character_change();
```
例外：锁定时补写 `avatar_asset_id` 等字段，要在设置 `characters_locked_at` **之前**完成，放在同一个事务里。

---

## 12. 行级安全（RLS）

**所有表都开启 RLS，并且不建任何策略**。我们的前端完全不连 Supabase，这一步只是兜底：Supabase 项目自带一个对外的数据接口（PostgREST），万一 anon key 泄露，别人也读不到任何表。FastAPI 和 worker 用 `postgres` 用户直连数据库，不受 RLS 影响。

社区列表、游玩数据、作者的统计、图片全部经过 FastAPI，由 API 检查可见性和"是否为作品所有者（当前游客）"。

---

## 13. 图片存储（存在数据库里）

不用 Supabase Storage（国内网络访问不了 `*.supabase.co`），头像和场景图直接存在 `assets.data` 里。

| 项 | 设计 |
|---|---|
| 格式和尺寸 | 统一转成 webp（质量 80）；头像 600×800，场景图 1280×720；单张约 60–150 KB |
| 写入 | worker 拿到 OpenRouter 返回的图片 → Pillow 转 webp、缩放 → `insert into assets (…, data)` → 把 `characters.avatar_asset_id` / `nodes.image_asset_id` 指过去 |
| 读取 | `GET /api/assets/{id}`：返回 `data`，`Content-Type: image/webp`，`Cache-Control: public, max-age=31536000, immutable`（同一个 id 的图片永远不变，重绘会产生新 id）；不需要游客 ID |
| 图片地址 | 不存库，统一是相对地址 `/api/assets/{id}`；草稿、版本快照、事件里都用这个 |
| 参考图 | 生图时从数据库读出角色头像，转成 base64 data URL 传给 OpenRouter（`input_references`），不需要公网地址 |
| 查询 | **列表和统计查询绝不能 `select *` 带上 `data` 列**；repo 里只有 `AssetRepo.get_bytes(id)` 读这一列 |
| 清理 | 重绘后被替换、**并且没有被任何发布版本的 `graph_json` 引用**的旧图片，30 天后由定时任务删除（已发布的版本必须一直能看到当时的图）；故事删除时级联删除 |

**体积估算**：一个故事最多约 26 张图 × 100 KB ≈ 2.6 MB。免费版数据库 500 MB，留出 100 MB 给其他表，大约能存 **150 个故事**（含重绘约 100 个）。快满时在 Supabase 后台能看到用量，可以清理测试故事或升级付费版。

---

## 14. 指标的计算口径（SQL）

以下都以 `v` 表示版本 id，只统计 `is_author = false` 的局（`play_sessions` 里本来就只有正式游玩）。
- **完成率、平均时长**只算已结束的局（`completed`、`abandoned`、`dropped`），进行中的局不算。
- **游玩次数、选择次数**包括进行中的局，所以地图会随玩家的选择立刻变色。
- **"一天"按北京时间划分**：`(started_at at time zone 'Asia/Shanghai')::date`。

**概览**
```sql
select count(*)                                                            as plays,
       count(*) filter (where status = 'playing')                          as playing,
       count(distinct player_id)                                           as players,
       avg((status = 'completed')::int) filter (where status <> 'playing') as completion_rate,
       avg(duration_ms) filter (where status <> 'playing')                 as avg_duration_ms,
       avg(nodes_visited)                                                  as avg_nodes
from play_sessions
where story_version_id = :v and not is_author;
```

**边流量**
```sql
with s as (
  select id, player_id as player, status from play_sessions
  where story_version_id = :v and not is_author
),
c as (
  select e.edge_id, e.node_id as from_node, e.session_id, s.player, s.status
  from play_events e join s on s.id = e.session_id
  where e.story_version_id = :v and e.type = 'choice'
)
select edge_id,
       count(*)                                                        as choices,
       count(*)::real / sum(count(*)) over (partition by from_node)    as share_in_node,
       count(distinct session_id)::real / (select count(*) from s)     as share_global,
       count(distinct player)                                          as players,
       avg((status = 'completed')::int) filter (where status <> 'playing') as completion_after
from c
group by edge_id, from_node;
```

**节点**：到达 = `node_enter` 的局数；流失 = `status = 'dropped' and last_node = 该节点` 的局数（`abandoned` 不计入）；停留时长中位数 = `percentile_cont(0.5) within group (order by dwell_ms)`（来自 `node_exit`）。

**路线**：按 `play_sessions.path` 分组计数，取前 N 条。

---

## 15. 定时任务

**全部由 worker 里的 arq cron 调度**（`apps/api/app/workers/cron.py`），不用 pg_cron。这样只有一套机制，需要重新投递任务时也能直接写 Redis。时间一律按北京时间（Asia/Shanghai）。

| 任务 | 频率 | 做什么 | 期 |
|---|---|---|---|
| `mark_dropped` | 每 5 分钟 | `status = 'playing'` 且 `last_event_at` 超过 30 分钟的局 → `dropped`，结束时间设为最后一次事件时间 | P0 |
| `reconcile_jobs` | 每 5 分钟，以及 worker 启动时 | `running` 且 `heartbeat_at` 超过 3 分钟没更新（worker 已经挂了）→ 尝试次数 < 2 则改回 `queued` 重新投递，否则标记失败；`queued` 超过 10 分钟没被执行 → 重新投递 | P0 |
| `aggregate_daily` | 每天 00:10 | 写入 `*_stats_daily`、`path_stats` | P1 |
| `update_community_scores` | 每小时 | 更新 `community_scores` | P1 |
| `generate_hints` | 每天 | 按规则生成 `improvement_hints` | P1 |
| `cleanup` | 每天 | 删除被替换 30 天以上、且没有被任何发布版本引用的图片；（如果用了 checkpointer）清理结束 7 天以上任务的 checkpoint | P1 |
| `update_generation_defaults` | 每天 | 计算 `story_features`，更新 `generation_defaults` | P2 |

---

## 16. Redis 设计

### 16.1 只做 5 件事
| # | 用途 | Key | 类型 | 大小控制 | 期 |
|---|---|---|---|---|---|
| 1 | **生成的结构化事件流**（设定、角色、节点、边、内容、图片、校验、进度） | `ip:{env}:job:{job_id}:events` | Stream | `XADD … MAXLEN ~ 500`；任务结束后 1 小时过期 | P0 |
| 2 | **任务队列**（含定时任务） | arq 的 `fast` 和 `bulk` 两个队列；arq cron | arq 内部结构 | `keep_result = 60` 秒 | P0 |
| 3 | **分布式锁** | `ip:{env}:lock:story:{story_id}:gen`（10 分钟）、`ip:{env}:lock:node:{node_id}:render`（3 分钟） | String，`SET NX PX` | 自动过期 | P0 |
| 4 | **逐字流式输出**（续写、叙述者面板、追问） | `ip:{env}:job:{job_id}:tokens` | Pub/Sub 频道 | 不存储 | P1 |
| 5 | **生成限流** | `ip:{env}:rl:gen:{player_id}:{yyyymmdd}`（2 天）、`ip:{env}:rl:fill:{player_id}:{yyyymmddHHMM}`（2 分钟） | String，`INCR` | 自动过期 | P1 |

**fast 队列**：`complete_character`、`avatar`、`fill_node`、`render_node`。**bulk 队列**：`intent_characters`、`storyline`、`visual`。

### 16.2 不放进 Redis 的（课程规模下用 Postgres）
任务进度、草稿修订号、埋点写入和去重、流失判定、实时统计、数据视图刷新（前端每 3 秒请求一次）、游玩数据缓存（HTTP 缓存头）、社区排序、统计缓存、分享短链、成本预算、大模型调用缓存（只在 `eval/` 本地做）、功能开关（配置文件）。以后数据量变大，再把埋点缓冲、实时计数、社区排序搬进 Redis。

### 16.3 不写盘
```conf
appendonly no
save ""
maxmemory 128mb
maxmemory-policy volatile-lru
bind 0.0.0.0                 # 容器内监听所有地址；对外只靠下面的端口映射控制
protected-mode yes
requirepass ${REDIS_PASSWORD}
```
- 本地开发时 API 和 worker 跑在宿主机上，所以 `docker-compose.dev.yml` 把端口**只映射到 `127.0.0.1:6379`**，同一局域网的其他电脑访问不到。
- Docker 只挂载配置文件，不挂载数据目录；容器日志限制为 10 MB × 2 个文件。

### 16.4 Redis 丢了怎么办
| 丢了什么 | 恢复方式 |
|---|---|
| 事件流 | 前端一律"先拉快照（`GET /stories/{id}/graph`），再接增量" |
| token 流（P1） | 生成完成后会推送完整的 `node_content`，内容也已经在 Postgres 里 |
| 队列里的任务 | `reconcile_jobs` 根据 `generation_jobs` 重新投递 |
| 锁 | 由 `generation_jobs` 的唯一索引兜底 |
| 限流计数（P1） | 当天清零，可以接受 |

### 16.5 流式生成的链路
```
前端 POST /nodes/{id}/fill
  → API：（P1 限流）→ 写 generation_jobs（唯一索引防重复）→ 投递到 fast 队列 → 返回 job_id
前端先 GET /stories/{id}/graph 拉快照，再连 GET /jobs/{id}/stream（SSE）
  → API：读 job:{id}:events（XREAD BLOCK）；P1 起同时订阅 job:{id}:tokens；前端按 id 去重
worker：
  → （P1）每批 token：PUBLISH job:{id}:tokens
  → 一段完成：写 Postgres（nodes、llm_calls，并让 revision + 1）→ XADD node_content
  → 结束：更新 generation_jobs → XADD done → 释放锁 → EXPIRE 事件流 3600 秒
```

---

## 17. 连接、迁移和运维

| 项 | 设计 |
|---|---|
| FastAPI 连接 | asyncpg，走 Supabase 的 session pooler（5432，`DATABASE_URL_DIRECT`，每条查询约 270ms）；如果改用 transaction 模式（6543 端口），要关闭预编译语句缓存（`statement_cache_size=0`），每条查询约 720ms。session pooler 每个项目最多 15 个客户端连接 |
| worker 连接 | asyncpg，同样可以走连接池；P1 如果启用 checkpointer，它需要直连或 session 模式（5432 端口），因为要用预编译语句和长连接 |
| 运行 | 本地：`pnpm dev` 启动 web（Next.js）、api（FastAPI）、两个 worker（arq + LangGraph），Redis 用 Docker；公网部署不在 MVP 范围 |
| 迁移 | SQL 迁移文件放在 `db/migrations/*.sql`，由我们自己的脚本 `pnpm db:migrate` 按文件名顺序执行（记录在 `schema_migrations` 表里，执行过的不再执行），连接用 `DATABASE_URL_DIRECT`；不依赖 Supabase CLI。后端用 asyncpg 直接写 SQL，不用 ORM，也不自动生成迁移 |
| 环境 | 开发共用**一个**托管项目（不在本地跑 Supabase）；自动化测试用 Docker 起的临时 Postgres 17 执行同一套迁移，不连线上库（迁移里没有任何 Supabase 专有的东西，普通 Postgres 就能跑） |
| 种子数据 | `db/seed/*.json` + `scripts/seed.py`（`pnpm db:seed`，幂等）：2–3 个示范故事（挂在 `is_system = true` 的系统游客名下），让社区一开始就有内容可玩 |
| 备份 | 依靠 Supabase 托管的每日备份；答辩前额外手动导出一次 |
| 免费版限制 | 闲置一段时间会被暂停；数据库 500 MB（图片也算在里面，见第 13 节），流量也有上限（以官网为准）。中期报告和答辩前确认项目处于活跃状态；用户实验期间考虑升级付费版（约每月 25 美元），已作为可选项列入项目思路第 14 节的预算 |

---

## 18. 分期

| 期 | 表和功能 |
|---|---|
| **P0**（11 月 2 日） | `profiles` `stories` `story_briefs` `plot_outlines` `story_messages` `characters` `nodes` `edges` `assets` `generation_jobs` `llm_calls` `story_versions` `play_sessions` `play_events`；角色锁定触发器；RLS 全部拒绝；图片存数据库和 `/api/assets` 接口；游客身份；`mark_dropped` 和 `reconcile_jobs` 两个定时任务；Redis 的事件流、任务队列、锁 |
| **P1**（11 月底） | `share_links` `story_stats_daily` `node_stats_daily` `edge_stats_daily` `path_stats` `improvement_hints` `community_scores`；视图 `user_endings`；`aggregate_daily`、`update_community_scores`、`generate_hints`、`cleanup`；Redis 的逐字流式输出和限流；（可选）LangGraph checkpoint |
| **P2**（12 月中） | `story_features` `generation_defaults` `content_reports`；`update_generation_defaults` |
