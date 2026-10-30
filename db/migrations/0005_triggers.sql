-- updated_at 自动更新、角色锁定保护（数据库设计第 11 节）

create function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end $$ language plpgsql;

create trigger profiles_updated_at        before update on profiles        for each row execute function set_updated_at();
create trigger stories_updated_at         before update on stories         for each row execute function set_updated_at();
create trigger characters_updated_at      before update on characters      for each row execute function set_updated_at();
create trigger nodes_updated_at           before update on nodes           for each row execute function set_updated_at();
create trigger edges_updated_at           before update on edges           for each row execute function set_updated_at();
create trigger generation_jobs_updated_at before update on generation_jobs for each row execute function set_updated_at();

-- 角色锁定后拒绝对 characters 的增、改、删。
-- 故事整体删除（级联）时 stories 行已不可见，所以不会被拦住。
create function forbid_locked_character_change() returns trigger as $$
begin
  if exists (select 1 from stories
             where id = coalesce(new.story_id, old.story_id)
               and characters_locked_at is not null) then
    raise exception 'characters are locked for story %', coalesce(new.story_id, old.story_id)
      using errcode = 'P0001', hint = 'characters_locked';
  end if;
  return coalesce(new, old);
end $$ language plpgsql;

create trigger characters_lock_guard
before insert or update or delete on characters
for each row execute function forbid_locked_character_change();
