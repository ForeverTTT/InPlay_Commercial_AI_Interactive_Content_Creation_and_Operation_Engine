-- 生成任务和成本（数据库设计第 7 节）

create table generation_jobs (
  id           uuid primary key default gen_random_uuid(),
  story_id     uuid not null references stories(id) on delete cascade,
  system       job_system not null,
  target_id    uuid,
  status       job_status not null default 'queued',
  params       jsonb not null default '{}',
  progress     jsonb not null default '{}',
  thread_id    text,
  heartbeat_at timestamptz,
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

create table llm_calls (
  id           bigint generated always as identity primary key,
  job_id       uuid references generation_jobs(id) on delete set null,
  story_id     uuid references stories(id) on delete set null,
  agent_node   text not null,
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
