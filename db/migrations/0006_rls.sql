-- 所有表开启 RLS，不建任何策略（数据库设计第 12 节）。
-- 前端不连 Supabase；这一步只是兜底，防止 anon key 泄露后通过 Supabase 自带的数据接口读到数据。
-- 后端用 postgres 用户直连（表的所有者），不受 RLS 影响。
alter table profiles        enable row level security;
alter table stories         enable row level security;
alter table story_briefs    enable row level security;
alter table plot_outlines   enable row level security;
alter table story_messages  enable row level security;
alter table characters      enable row level security;
alter table nodes           enable row level security;
alter table edges           enable row level security;
alter table assets          enable row level security;
alter table generation_jobs enable row level security;
alter table llm_calls       enable row level security;
alter table story_versions  enable row level security;
alter table play_sessions   enable row level security;
alter table play_events     enable row level security;
