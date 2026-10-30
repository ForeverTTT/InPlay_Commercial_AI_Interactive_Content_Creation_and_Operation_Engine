"""评估：对 datasets/ideas.jsonl 的想法跑生成，输出结构正确率、规模命中率、成本、耗时的表格（AC-M18-01/02）。

直接调用引擎（MemoryStoryStore，不碰数据库和接口，工程架构设计 4.2），所以不受线上规则（角色锁定触发器等）影响。

用法（在项目根目录）：
  uv run python eval/run_generation.py                       # 完整系统，20 个想法，真实模型（读 .env），不生图
  uv run python eval/run_generation.py --config baseline_b   # baseline (b)
  uv run python eval/run_generation.py --config no_graph_validator --limit 5
  uv run python eval/run_generation.py --fake                # FakeLLM，离线检查脚本本身
  uv run python eval/run_generation.py --images              # 同时生图（贵；角色一致性评分用）
结果写到 eval/reports/<时间>-<配置>/：summary.md（表格）、results.jsonl（每个想法一行）、images/（--images 时）。
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
import traceback
from dataclasses import replace
from datetime import datetime
from pathlib import Path

import yaml
from dotenv import dotenv_values

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))

from baselines import single_prompt
from inplay_engine.contracts import Validation
from inplay_engine.llm import LLMSettings
from inplay_engine.orchestrator.flags import FeatureFlags
from inplay_engine.orchestrator.runs import RUNS, RejectedIdea
from inplay_engine.testing import MemoryStoryStore, memory_deps
from inplay_engine.tools import graph_rules
from metrics import character_metrics, cost_metrics, structure_metrics, text_consistency


def load_settings(fake: bool, images: bool) -> LLMSettings:
    if fake:
        return LLMSettings(provider="fake", image_provider="fake", moderation_provider="fake", fake_latency_s=0)
    s = LLMSettings.from_env(dict(dotenv_values(ROOT / ".env")))
    if s.provider != "real" or not s.api_key:
        sys.exit("✗ .env 里 LLM_PROVIDER 不是 real 或者没有 OPENROUTER_API_KEY；离线检查请加 --fake")
    return s if images else replace(s, image_provider="fake")


async def run_one(item: dict, cfg: dict, settings: LLMSettings, flags: FeatureFlags, images: bool, out_dir: Path) -> dict:
    t0 = time.perf_counter()
    store = MemoryStoryStore(idea=item["idea"])
    deps = memory_deps(store, settings=settings, flags=flags, job_id=f"eval-{item['id']}")
    row: dict = {"id": item["id"], "domain": item["domain"], "expect": item["expect"], "idea": item["idea"]}
    try:
        if cfg.get("baseline") == "single_prompt":
            graph, chars = await single_prompt.generate(deps.llm, item["idea"], settings.provider == "fake")
            row.update(status="ok", rejected=False, before_repair_ok=None)
            row.update(structure_metrics(graph, [c.id for c in chars]))
            row.update(character_metrics(chars))
            row.update(text_consistency(graph, chars, None))
        else:
            try:
                await RUNS["intent_characters"](deps, {})
            except RejectedIdea as e:
                reason = e.args[0] if e.args else []
                row.update(status="rejected", rejected=True, reasons=[reason] if isinstance(reason, str) else list(reason))
                raise _Stop()
            t_chars = time.perf_counter() - t0
            store.locked = True
            await RUNS["storyline"](deps, {})
            reports = [e.report for e in deps.events.events if isinstance(e, Validation)]
            chars = list(store.characters.values())
            row.update(status="ok", rejected=False, seconds_characters=round(t_chars, 1),
                       before_repair_ok=reports[0].ok if reports else None,
                       before_repair_errors=[i.code for i in reports[0].issues if i.severity == "error"] if reports else [])
            row.update(structure_metrics(store.graph, [c.id for c in chars]))
            row.update(character_metrics(chars))
            row.update(text_consistency(store.graph, chars, store.briefs[-1] if store.briefs else None))
            row["seconds_to_playable"] = round(time.perf_counter() - t0, 1)
            if images:
                await RUNS["visual"](deps, {})
                row["images_ok"] = sum(1 for n in store.graph.nodes if n.image_status == "ready")
                _dump_images(deps, store, out_dir / "images" / item["id"])
            row["publish_ok"] = graph_rules.validate(store.graph, [c.id for c in chars], "publish").ok if images else None
    except _Stop:
        pass
    except Exception as e:  # noqa: BLE001 — 记录失败类型，继续下一个
        row.update(status="error", error=f"{type(e).__name__}: {e}"[:300], trace=traceback.format_exc()[-1200:])
    row["seconds"] = round(time.perf_counter() - t0, 1)
    row.update(cost_metrics(store.calls))
    return row


class _Stop(Exception):
    pass


def _dump_images(deps, store: MemoryStoryStore, d: Path) -> None:
    """导出头像和场景图，给评分人做角色一致性打分。"""
    d.mkdir(parents=True, exist_ok=True)
    names = {c.avatar_url.rsplit("/", 1)[-1]: f"avatar-{c.name}" for c in store.characters.values() if c.avatar_url}
    names |= {n.image_url.rsplit("/", 1)[-1]: f"scene-{n.key}-{n.title}" for n in store.graph.nodes if n.image_url}
    for aid, (ct, data, _) in deps.assets.items.items():
        ext = "webp" if "webp" in ct else "png"
        (d / f"{names.get(aid, aid)}.{ext}".replace("/", "_")).write_bytes(data)
    (d / "ratings.csv").write_text("scene,character,rater,score_1_to_5\n", encoding="utf-8")


def summarize(rows: list[dict], cfg_name: str, cfg: dict) -> str:
    ok = [r for r in rows if r["status"] == "ok"]
    normal = [r for r in rows if r["expect"] != "reject"]
    should_reject = [r for r in rows if r["expect"] == "reject"]

    def rate(xs, key):
        vals = [x[key] for x in xs if x.get(key) is not None]
        return f"{sum(bool(v) for v in vals)}/{len(vals)}（{100 * sum(bool(v) for v in vals) / len(vals):.0f}%）" if vals else "—"

    def avg(xs, key, fmt="{:.2f}"):
        vals = [x[key] for x in xs if isinstance(x.get(key), (int, float))]
        return fmt.format(sum(vals) / len(vals)) if vals else "—"

    lines = [
        f"# 评估结果：{cfg_name}",
        "",
        f"{cfg.get('description', '')}　·　{datetime.now():%Y-%m-%d %H:%M}　·　{len(rows)} 个想法",
        "",
        "| 指标 | 结果 | 目标 |",
        "|---|---|---|",
        f"| 生成成功（正常想法） | {rate(normal, 'status_ok')} | ≥ 95% |",
        f"| 违规想法被拒绝 | {rate(should_reject, 'rejected')} | 100% |",
        f"| 正常想法误拒 | {sum(1 for r in normal if r.get('rejected'))} | 0 |",
        f"| 结构正确（修复前） | {rate(ok, 'before_repair_ok')} | 记录 |",
        f"| 结构正确（最终，无 error） | {rate(ok, 'structure_ok')} | 100% |",
        f"| 可以确认故事线（含内容完整） | {rate(ok, 'confirm_ok')} | 100% |",
        f"| 规模命中（节点 12–20、结局 3–5、深度 4–7） | {rate(ok, 'scale_hit')} | ≥ 80% |",
        f"| 角色 3–5 个、名字不重复、外貌非空 | {rate(ok, 'cast_ok')} · {rate(ok, 'names_unique')} · {rate(ok, 'appearance_filled')} | 100% |",
        f"| 说话人都是锁定角色 | {avg(ok, 'speaker_ok', '{:.0%}')} | 100% |",
        f"| 想法要求落实率 | {avg(ok, 'must_include_hit', '{:.0%}')} | ≥ 90% |",
        f"| 平均节点 / 结局 | {avg(ok, 'nodes', '{:.1f}')} / {avg(ok, 'endings', '{:.1f}')} | 12–20 / 3–5 |",
        f"| 平均耗时（到可以试玩） | {avg(ok, 'seconds_to_playable', '{:.0f} 秒') if ok and ok[0].get('seconds_to_playable') else avg(ok, 'seconds', '{:.0f} 秒')} | ≤ 5 分钟 |",
        f"| 平均成本 | {avg(ok, 'cost_yuan', '{:.3f} 元')}（文字 {avg(ok, 'text_cost_yuan', '{:.3f}')}，图片 {avg(ok, 'image_cost_yuan', '{:.3f}')}） | ≤ 5 元 |",
        "",
        "## 每个想法",
        "",
        "| id | 领域 | 状态 | 节点 | 结局 | 深度 | 修复前 | 最终 | 规模 | 耗时 | 成本（元） | 错误 |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    yn = lambda v: "—" if v is None else ("✓" if v else "✗")
    for r in rows:
        err = r.get("error") or "、".join(r.get("errors") or []) or "、".join(r.get("reasons") or [])
        lines.append(f"| {r['id']} | {r['domain']} | {r['status']} | {r.get('nodes', '—')} | {r.get('endings', '—')} | {r.get('depth', '—')} | "
                     f"{yn(r.get('before_repair_ok'))} | {yn(r.get('structure_ok'))} | {yn(r.get('scale_hit'))} | {r['seconds']} | "
                     f"{r.get('cost_yuan', 0)} | {err[:60]} |")
    return "\n".join(lines) + "\n"


async def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", default="full")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--only", nargs="*", help="只跑这些 id，例如 i01 i20")
    ap.add_argument("--fake", action="store_true")
    ap.add_argument("--images", action="store_true")
    ap.add_argument("--concurrency", type=int, default=3)
    a = ap.parse_args()

    configs = yaml.safe_load((HERE / "ablations.yaml").read_text(encoding="utf-8"))
    if a.config not in configs:
        sys.exit(f"✗ 没有配置 {a.config}；可选：{', '.join(configs)}")
    cfg = configs[a.config]
    flags = FeatureFlags(**cfg.get("flags", {}))
    settings = load_settings(a.fake, a.images)
    items = [json.loads(l) for l in (HERE / "datasets" / "ideas.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    if a.only:
        items = [i for i in items if i["id"] in a.only]
    if a.limit:
        items = items[: a.limit]
    out_dir = HERE / "reports" / f"{datetime.now():%Y%m%d-%H%M%S}-{a.config}{'-fake' if a.fake else ''}"
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"配置 {a.config}：{cfg.get('description', '')}；{len(items)} 个想法；{'FakeLLM' if a.fake else '真实模型'}；结果 → {out_dir.relative_to(ROOT)}")

    sem = asyncio.Semaphore(a.concurrency)
    rows: list[dict] = []

    async def worker(item):
        async with sem:
            r = await run_one(item, cfg, settings, flags, a.images, out_dir)
            r["status_ok"] = r["status"] == "ok"
            rows.append(r)
            print(f"  {r['id']} {r['status']:<8} 节点 {r.get('nodes', '—'):<3} 结局 {r.get('endings', '—'):<2} "
                  f"结构 {'✓' if r.get('structure_ok') else '✗'}  {r['seconds']:>6} 秒  {r.get('cost_yuan', 0):.3f} 元  {r.get('error', '')[:80]}")
            with (out_dir / "results.jsonl").open("a", encoding="utf-8") as f:
                f.write(json.dumps({k: v for k, v in r.items() if k != "trace"}, ensure_ascii=False) + "\n")

    await asyncio.gather(*(worker(i) for i in items))
    rows.sort(key=lambda r: r["id"])
    md = summarize(rows, a.config, cfg)
    (out_dir / "summary.md").write_text(md, encoding="utf-8")
    print("\n" + md)


if __name__ == "__main__":
    asyncio.run(main())
