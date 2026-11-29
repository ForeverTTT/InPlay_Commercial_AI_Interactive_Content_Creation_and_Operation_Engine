-- 茶铺寻踪是系统示范故事，一并作为样例作品给所有登录用户看。
update stories set is_sample = true
where title = '茶铺寻踪' and deleted_at is null and current_version_id is not null;
