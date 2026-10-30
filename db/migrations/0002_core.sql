-- 用户和创作（数据库设计第 5、6 节）

create table profiles (
  id            uuid primary key,
  nickname      text not null,
  is_system     boolean not null default false,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table stories (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              uuid not null references profiles(id) on delete cascade,
  idea                  text not null,
  title                 text,
  logline               text,
  stage                 story_stage not null default 'idea',
  revision              integer not null default 0,
  current_brief_version integer,
  characters_locked_at  timestamptz,
  current_version_id    uuid,
  visibility            visibility not null default 'public',
  last_step             text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  deleted_at            timestamptz
);
create index on stories (owner_id, updated_at desc) where deleted_at is null;

create table story_briefs (
  id          uuid primary key default gen_random_uuid(),
  story_id    uuid not null references stories(id) on delete cascade,
  version     integer not null,
  brief       jsonb not null,
  source      item_source not null default 'ai',
  hash        text not null,
  created_at  timestamptz not null default now(),
  unique (story_id, version)
);

create table plot_outlines (
  id             uuid primary key default gen_random_uuid(),
  story_id       uuid not null references stories(id) on delete cascade,
  version        integer not null,
  brief_version  integer not null,
  outline        jsonb not null,
  created_at     timestamptz not null default now(),
  unique (story_id, version)
);

create table story_messages (
  id          bigint generated always as identity primary key,
  story_id    uuid not null references stories(id) on delete cascade,
  role        message_role not null,
  kind        message_kind not null,
  content     text not null,
  payload     jsonb,
  created_at  timestamptz not null default now()
);
create index on story_messages (story_id, id);

create table characters (
  id                  uuid primary key default gen_random_uuid(),
  story_id            uuid not null references stories(id) on delete cascade,
  key                 text not null,
  name                text not null,
  role                text not null,
  narrative_function  narrative_fn not null default 'other',
  personality         text[] not null default '{}',
  motivation          text,
  secret              text,
  speech_style        text,
  relationships       jsonb not null default '[]',
  bio                 text,
  appearance          text,
  is_user_created     boolean not null default false,
  sort_order          integer not null default 0,
  avatar_asset_id     uuid,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (story_id, key)
);
create index on characters (story_id, sort_order);

create table nodes (
  id              uuid primary key default gen_random_uuid(),
  story_id        uuid not null references stories(id) on delete cascade,
  key             text not null,
  title           text not null,
  summary         text,
  act_ref         text,
  beat_ref        text,
  narration       text,
  lines           jsonb not null default '[]',
  character_ids   uuid[] not null default '{}',
  mood            text,
  choice_setup    text,
  visual_brief    jsonb,
  is_start        boolean not null default false,
  is_ending       boolean not null default false,
  ending_type     ending_type,
  content_status  content_status not null default 'empty',
  image_status    image_status not null default 'none',
  image_asset_id  uuid,
  source          item_source not null default 'ai',
  pos_x           real,
  pos_y           real,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (story_id, key),
  check (is_ending or ending_type is null)
);
create unique index one_start_per_story on nodes (story_id) where is_start;
create index on nodes (story_id);

create table edges (
  id          uuid primary key default gen_random_uuid(),
  story_id    uuid not null references stories(id) on delete cascade,
  key         text not null,
  from_node   uuid not null references nodes(id) on delete cascade,
  to_node     uuid not null references nodes(id) on delete cascade,
  label       text not null,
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

-- 图片存在数据库里（数据库设计第 13 节）；图片地址统一是 /api/assets/{id}
create table assets (
  id             uuid primary key default gen_random_uuid(),
  story_id       uuid not null references stories(id) on delete cascade,
  owner_kind     asset_owner not null,
  owner_id       uuid not null,
  content_type   text not null default 'image/webp',
  data           bytea,
  prompt         text,
  ref_asset_ids  uuid[] not null default '{}',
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
create index on assets (story_id);

alter table characters add foreign key (avatar_asset_id) references assets(id) on delete set null;
alter table nodes      add foreign key (image_asset_id)  references assets(id) on delete set null;
