"""AssetService：图片转 webp、读取（工程架构设计 8.4）。头像 600×800，场景图 1280×720，质量 80。"""
from __future__ import annotations

import asyncio
import io

from PIL import Image, ImageOps

SIZES = {"3:4": (600, 800), "16:9": (1280, 720)}


def _convert(data: bytes, aspect: str) -> tuple[bytes, int, int]:
    img = Image.open(io.BytesIO(data)).convert("RGB")
    size = SIZES.get(aspect, (1280, 720))
    img = ImageOps.fit(img, size, Image.LANCZOS, centering=(0.5, 0.4))
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=80, method=4)
    return buf.getvalue(), img.width, img.height


async def to_webp(data: bytes, aspect: str = "16:9") -> tuple[bytes, int, int]:
    return await asyncio.to_thread(_convert, data, aspect)


def url(asset_id) -> str:
    return f"/api/assets/{asset_id}"


async def get(conn, asset_id: str) -> tuple[str, bytes, str, bool] | None:
    """AssetRepo.get_bytes：唯一读取 assets.data 列的地方。返回 (类型, 数据, 作者 id, 是否公开)。

    公开 = 故事已发布、没下架、没删除，并且这张图在当前版本快照里（封面、场景图或头像）。
    """
    row = await conn.fetchrow("""
      select a.content_type, a.data, s.owner_id,
        (s.deleted_at is null and s.visibility <> 'delisted' and v.id is not null
         and (v.cover_asset_id = a.id or position(('/api/assets/' || a.id::text) in v.graph_json::text) > 0)) as public
      from assets a join stories s on s.id = a.story_id
      left join story_versions v on v.id = s.current_version_id
      where a.id = $1::uuid and a.data is not null""", asset_id)
    if row is None:
        return None
    return row["content_type"], bytes(row["data"]), str(row["owner_id"]), bool(row["public"])
