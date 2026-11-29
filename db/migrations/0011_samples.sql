-- 样例知识库和样例作品：所有登录用户都能看到、引用，不能删除。
alter table knowledge_bases add column is_sample boolean not null default false;
alter table stories add column is_sample boolean not null default false;

update knowledge_bases k set is_sample = true
from profiles p
where k.owner_id = p.id and p.nickname = 'ForeverT'
  and k.name in ('企业合规与商业道德', '采购和财务合规')
  and k.status = 'ready';

update stories s set is_sample = true
from profiles p
where s.owner_id = p.id and p.nickname = 'ForeverT'
  and s.deleted_at is null
  and s.title in ('柜台风暴', '钥匙未至');
