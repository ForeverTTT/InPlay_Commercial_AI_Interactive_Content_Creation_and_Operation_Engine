-- 枚举类型（数据库设计第 4 节）
create type story_stage as enum (
  'idea', 'characters', 'characters_locked', 'storyline',
  'storyline_confirmed', 'rendered', 'published'
);
create type visibility      as enum ('public', 'unlisted', 'delisted');
create type message_role    as enum ('user', 'narrator');
create type message_kind    as enum ('idea', 'clarify_question', 'clarify_answer', 'edit_request', 'note');
create type narrative_fn    as enum ('protagonist', 'ally', 'antagonist', 'mentor', 'foil', 'other');
create type ending_type     as enum ('good', 'neutral', 'bad');
create type content_status  as enum ('empty', 'writing', 'ready', 'failed');
create type image_status    as enum ('none', 'dirty', 'rendering', 'ready', 'failed');
create type item_source     as enum ('ai', 'user');
create type asset_owner     as enum ('character', 'node');
create type asset_status    as enum ('pending', 'ready', 'failed');
create type job_system      as enum ('intent_characters', 'storyline', 'visual',
                                     'complete_character', 'avatar', 'fill_node', 'render_node');
create type job_status      as enum ('queued', 'running', 'done', 'failed', 'cancelled');
create type call_kind       as enum ('llm', 'image', 'moderation');
create type play_source     as enum ('community', 'link', 'direct');
create type session_status  as enum ('playing', 'completed', 'abandoned', 'dropped');
create type event_type      as enum ('session_start', 'node_enter', 'choice', 'node_exit',
                                     'ending_reach', 'heartbeat');
create type target_kind     as enum ('node', 'edge', 'story');
create type hint_severity   as enum ('info', 'warn', 'critical');
