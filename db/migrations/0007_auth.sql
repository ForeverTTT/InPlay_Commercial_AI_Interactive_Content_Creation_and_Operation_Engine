-- 用户注册和登录（用户名 + 邮箱验证码 + 密码）。
-- profiles 同时存三种身份：
--   user   注册用户：可以创作、看自己作品的数据
--   guest  访客：没登录也能玩社区故事，只用于游玩埋点（cookie inplay_vid）
--   system 系统账号：示范故事的作者
alter table profiles
  add column kind              text not null default 'guest' check (kind in ('guest', 'user', 'system')),
  add column username          text,
  add column email             text,
  add column password_hash     text,
  add column email_verified_at timestamptz;

update profiles set kind = 'system' where is_system;

create unique index profiles_username_key on profiles (lower(username)) where username is not null;
create unique index profiles_email_key    on profiles (lower(email))    where email is not null;
alter table profiles add constraint profiles_user_fields check (
  kind <> 'user' or (username is not null and email is not null and password_hash is not null));

-- 邮箱验证码：只存哈希；10 分钟过期；最多试 5 次
create table email_codes (
  id          bigint generated always as identity primary key,
  email       text not null,
  purpose     text not null check (purpose in ('register', 'reset')),
  code_hash   text not null,
  attempts    integer not null default 0,
  expires_at  timestamptz not null,
  consumed_at timestamptz,
  ip          text,
  created_at  timestamptz not null default now()
);
create index on email_codes (lower(email), purpose, created_at desc);

-- 登录会话：cookie 里是随机 token，库里只存 sha256
create table auth_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references profiles(id) on delete cascade,
  token_hash   text not null unique,
  user_agent   text,
  ip           text,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at   timestamptz not null,
  revoked_at   timestamptz
);
create index on auth_sessions (user_id) where revoked_at is null;

alter table email_codes   enable row level security;
alter table auth_sessions enable row level security;
