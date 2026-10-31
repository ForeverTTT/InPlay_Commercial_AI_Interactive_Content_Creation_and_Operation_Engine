-- 生成提速、可调的生成参数、文字版故事（2026-10-31）

-- 输入里命中服务商缓存的 token 数（DeepSeek 命中缓存的输入约为原价的十分之一），用来验证提示词缓存的效果
alter table llm_calls add column tokens_cached integer not null default 0;

-- 每个故事的生成参数：角色数、幕数、场景数、结局数、选项数、最长路线、对白长度、画面比例……
-- 空对象 = 全部用默认值（默认值就是改造前写死的值），由 inplay_engine.contracts.GenerationSettings 校验
alter table stories add column generation_settings jsonb not null default '{}'::jsonb;

-- 文字版故事：角色生成后由 treatment_writer 写一篇完整的故事梗概，作者可以修改；故事线按它来规划
alter table stories
  add column treatment            text,
  add column treatment_source     item_source,
  add column treatment_updated_at timestamptz;

-- 单独重写文字版故事（快速队列）
alter type job_system add value if not exists 'treatment';
