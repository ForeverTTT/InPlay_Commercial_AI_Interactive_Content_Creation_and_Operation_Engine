-- ToB：私有知识库（RAG）、有出处的故事、培训分析报告（2026-11-21，见 doc/11.21更新 私有知识库/InPlay_ToB技术设计.md 第 2 节）
-- 只新增表和列；故事不挂知识库时，现有表的新列都是默认值，行为不变。

create extension if not exists vector;
create extension if not exists pg_trgm;

create table knowledge_bases (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references profiles(id) on delete cascade,
  name        text not null,
  domain      text not null default '',
  status      text not null default 'empty',          -- empty / indexing / ready / failed
  progress    jsonb not null default '{}',             -- {step, label, done, total}：知识库页的处理进度
  error       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index on knowledge_bases (owner_id, created_at desc);

create table kb_documents (
  id            uuid primary key default gen_random_uuid(),
  kb_id         uuid not null references knowledge_bases(id) on delete cascade,
  title         text not null,
  kind          text not null default 'txt',
  content       text not null,                         -- 规范化后的全文；出处定位以它为准
  content_hash  text not null,
  lines         integer not null,
  status        text not null default 'pending',       -- pending / ready / failed
  error         text,
  created_at    timestamptz not null default now(),
  unique (kb_id, content_hash)
);

create table kb_categories (
  id               uuid primary key default gen_random_uuid(),
  kb_id            uuid not null references knowledge_bases(id) on delete cascade,
  name             text not null,
  description      text not null default '',
  sort             integer not null default 0,
  edited_by_author boolean not null default false,
  unique (kb_id, name)
);

create table kb_sections (
  id            uuid primary key default gen_random_uuid(),
  doc_id        uuid not null references kb_documents(id) on delete cascade,
  category_id   uuid references kb_categories(id) on delete set null,
  heading_path  text not null,
  ord           integer not null,
  line_start    integer not null,
  line_end      integer not null,
  char_start    integer not null,
  char_end      integer not null
);
create index on kb_sections (doc_id);

create table kb_chunks (
  id            uuid primary key default gen_random_uuid(),
  section_id    uuid not null references kb_sections(id) on delete cascade,
  ord           integer not null,
  text          text not null,
  text_hash     text not null,
  line_start    integer not null,
  line_end      integer not null,
  char_start    integer not null,
  char_end      integer not null,
  sentences     jsonb not null default '[]',
  embedding     vector(1536)
);
create index on kb_chunks (section_id);
create index on kb_chunks using gin (text gin_trgm_ops);

create table kb_points (
  id               uuid primary key default gen_random_uuid(),
  kb_id            uuid not null references knowledge_bases(id) on delete cascade,
  category_id      uuid references kb_categories(id) on delete set null,
  title            text not null,
  summary          text not null,
  kind             text not null,
  must_rule        text,
  section_ids      uuid[] not null,
  chunk_ids        uuid[] not null,
  embedding        vector(1536),
  edited_by_author boolean not null default false,
  stale            boolean not null default false,     -- 来源小节已被删除（作者确认过的知识点不自动删除）
  created_at       timestamptz not null default now()
);
create index on kb_points (kb_id);

create table embedding_cache (
  text_hash   text not null,
  model       text not null,
  embedding   vector(1536) not null,
  primary key (text_hash, model)
);

create table story_kbs (
  story_id    uuid not null references stories(id) on delete cascade,
  kb_id       uuid not null references knowledge_bases(id) on delete restrict,
  point_ids   uuid[] not null default '{}',
  primary key (story_id, kb_id)
);
create index on story_kbs (kb_id);

alter table nodes  add column point_ids   uuid[] not null default '{}',
                   add column citations   jsonb  not null default '[]',
                   add column interaction jsonb,
                   add column is_gameover boolean not null default false,
                   add column ending_reason   text,
                   add column ending_citation jsonb;
alter table edges  add column assessment jsonb,
                   add column quote_ref  jsonb,
                   add column condition  text check (condition in ('pass', 'fail'));
alter table play_events add column meta jsonb;
alter table stories add column report_cache jsonb;
alter type job_system add value if not exists 'kb_index';
alter type job_system add value if not exists 'report';

alter table knowledge_bases enable row level security;
alter table kb_documents    enable row level security;
alter table kb_categories   enable row level security;
alter table kb_sections     enable row level security;
alter table kb_chunks       enable row level security;
alter table kb_points       enable row level security;
alter table embedding_cache enable row level security;
alter table story_kbs       enable row level security;
