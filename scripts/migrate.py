"""按文件名顺序执行 db/migrations/*.sql（工程架构设计 7.1、数据库设计第 17 节）。

执行过的文件记录在 schema_migrations 表里，不会重复执行；每个文件在一个事务里执行，失败整体回滚。
用法：uv run python scripts/migrate.py [--dsn postgresql://...]   默认读 .env 的 DATABASE_URL_DIRECT
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import sys
from pathlib import Path

import asyncpg
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parent.parent
MIGRATIONS = ROOT / "db" / "migrations"


async def migrate(dsn: str, *, quiet: bool = False) -> list[str]:
    conn = await asyncpg.connect(dsn, timeout=30)
    applied_now: list[str] = []
    try:
        await conn.execute("""create table if not exists schema_migrations (
            filename text primary key, checksum text not null, applied_at timestamptz not null default now())""")
        await conn.execute("alter table schema_migrations enable row level security")
        done = {r["filename"]: r["checksum"] for r in await conn.fetch("select filename, checksum from schema_migrations")}
        for path in sorted(MIGRATIONS.glob("*.sql")):
            sql = path.read_text(encoding="utf-8")
            checksum = hashlib.sha1(sql.encode()).hexdigest()
            if path.name in done:
                if done[path.name] != checksum and not quiet:
                    print(f"  ! {path.name} 已执行过，但内容被修改了（不会重新执行；需要改表请新建一个迁移文件）")
                continue
            async with conn.transaction():
                await conn.execute(sql)
                await conn.execute("insert into schema_migrations (filename, checksum) values ($1, $2)", path.name, checksum)
            applied_now.append(path.name)
            if not quiet:
                print(f"  ✓ {path.name}")
        if not applied_now and not quiet:
            print("  数据库已经是最新的")
    finally:
        await conn.close()
    return applied_now


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dsn")
    args = ap.parse_args()
    dsn = args.dsn or dotenv_values(ROOT / ".env").get("DATABASE_URL_DIRECT")
    if not dsn:
        sys.exit("缺少 DATABASE_URL_DIRECT（见 doc/InPlay_配置指南.md 第 2 节）")
    print("执行数据库迁移…")
    asyncio.run(migrate(dsn))


if __name__ == "__main__":
    main()
