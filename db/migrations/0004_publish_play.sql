-- 发布、游玩和埋点（数据库设计第 8、9 节）

create table story_versions (
  id               uuid primary key default gen_random_uuid(),
  story_id         uuid not null references stories(id) on delete cascade,
  version_no       integer not null,
  graph_json       jsonb not null,
  title            text not null,
  logline          text,
  cover_asset_id   uuid references assets(id) on delete set null,
  cover_url        text,
  draft_revision   integer not null,
  publish_checks   jsonb not null,
  node_count       integer not null,
  ending_count     integer not null,
  is_current       boolean not null default true,
  published_at     timestamptz not null default now(),
  unique (story_id, version_no)
);
create unique index one_current_version on story_versions (story_id) where is_current;
create index on story_versions (published_at desc) where is_current;

alter table stories add foreign key (current_version_id) references story_versions(id) on delete set null;

create table play_sessions (
  id                uuid primary key default gen_random_uuid(),
  story_id          uuid not null references stories(id) on delete cascade,
  story_version_id  uuid not null references story_versions(id) on delete cascade,
  player_id         uuid not null references profiles(id) on delete cascade,
  source            play_source not null default 'direct',
  is_author         boolean not null default false,
  status            session_status not null default 'playing',
  started_at        timestamptz not null default now(),
  last_event_at     timestamptz not null default now(),
  ended_at          timestamptz,
  last_node         uuid,
  ending_node       uuid,
  path              uuid[] not null default '{}',
  nodes_visited     integer not null default 0,
  duration_ms       integer
);
create index on play_sessions (story_version_id, started_at);
create index on play_sessions (player_id, started_at desc);
create index on play_sessions (status, last_event_at) where status = 'playing';
create index on play_sessions (story_id, started_at);

create table play_events (
  event_id          uuid primary key,
  session_id        uuid not null references play_sessions(id) on delete cascade,
  story_version_id  uuid not null,
  type              event_type not null,
  node_id           uuid,
  edge_id           uuid,
  seq               integer not null,
  dwell_ms          integer,
  client_ts         timestamptz,
  server_ts         timestamptz not null default now()
);
create index on play_events (story_version_id, server_ts);
create index on play_events (session_id, seq);
create index on play_events (story_version_id, edge_id) where type = 'choice';

create view user_endings as
select player_id, story_id, ending_node,
       min(ended_at) as first_reached_at, count(*) as times
from play_sessions
where status = 'completed'
group by player_id, story_id, ending_node;
