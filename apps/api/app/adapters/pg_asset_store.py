"""ports.AssetStore 的 Postgres 实现：图片转 webp 后存进 assets.data（数据库设计第 13 节）。"""
from __future__ import annotations

import asyncpg
from inplay_engine.ports import ImageMeta

from ..services.assets import to_webp


class PgAssetStore:
    def __init__(self, pool: asyncpg.Pool):
        self.pool = pool

    async def save_image(self, story_id, owner_kind, owner_id, data: bytes, meta: ImageMeta):
        webp, w, h = await to_webp(data, meta.aspect)
        aid = await self.pool.fetchval("""
          insert into assets (story_id, owner_kind, owner_id, content_type, data, prompt, ref_asset_ids, seed, provider,
                              model, width, height, bytes, status, cost_cents)
          values ($1, $2, $3, 'image/webp', $4, $5, $6, $7, $8, $9, $10, $11, $12, 'ready', $13)
          returning id""", story_id, owner_kind, owner_id, webp, meta.prompt[:4000], meta.ref_asset_ids, meta.seed,
            meta.provider, meta.model, w, h, len(webp), meta.cost_cents)
        return str(aid), f"/api/assets/{aid}"

    async def load_image(self, asset_id):
        row = await self.pool.fetchrow("select content_type, data from assets where id = $1 and data is not null",
                                       asset_id)
        if row is None:
            raise KeyError(asset_id)
        return row["content_type"], bytes(row["data"])
