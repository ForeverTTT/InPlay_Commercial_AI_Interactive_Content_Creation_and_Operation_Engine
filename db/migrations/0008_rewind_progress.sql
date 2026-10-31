-- 结局页"回到上一个分岔点"（界面设计 v3 第 9 节）：从分岔点重选，开一局新的会话。
--   parent_session_id  从哪一局回退过来；null = 从头开始的正式一局
--   branch_node        回退到的分岔节点
-- 回退局只用于玩家自己的进度（已解锁结局、我玩过的），作者看板和社区热度都不统计，避免同一次游玩算两遍。
alter table play_sessions
  add column parent_session_id uuid references play_sessions(id) on delete set null,
  add column branch_node       uuid;

-- 已解锁结局：按玩家 + 故事查到达过的结局
create index play_sessions_player_story on play_sessions (player_id, story_id) where status = 'completed';
-- 结局占比：按故事统计正式局的结局分布
create index play_sessions_story_ending on play_sessions (story_id, ending_node)
  where status = 'completed' and not is_author and parent_session_id is null;
