"""提速改动和生成参数：文字版故事和头像同时进行、写场景提前到建图期间、场景提示词前缀固定（可缓存）、
生图提示词不再调用文字模型、生成参数进提示词。全部用假模型和内存存储。"""
import pytest

from inplay_engine.contracts import GenerationSettings
from inplay_engine.orchestrator.runs import RUNS
from inplay_engine.systems.story.nodes import production
from inplay_engine.testing import MemoryStoryStore, memory_deps
from inplay_engine.tools.prompts import PromptLibrary


@pytest.fixture
def store():
    return MemoryStoryStore(idea="一个刚入职的银行柜员第一次独自接待要汇出全部积蓄的老人")


async def test_treatment_written_alongside_avatars(store):
    deps = memory_deps(store)
    deps.images.latency_s = 0.05  # 头像比文字版故事慢：文字版故事应该在头像画完之前就推送出来
    await RUNS["intent_characters"](deps, {})
    types = deps.events.types()
    assert store.treatment and store.treatment_source == "ai"
    assert types.count("character_added") == 4 and types.count("avatar_ready") == 4
    last_avatar = max(i for i, t in enumerate(types) if t == "avatar_ready")
    assert types.index("treatment_ready") < last_avatar
    # 关系里的角色位 key 都换成了真实 id（并行写、一个一个存的时候也能对上）
    ids = set(store.characters)
    assert all(r.target in ids for c in store.characters.values() for r in c.relationships)


async def test_scenes_start_while_map_is_being_built(store, monkeypatch):
    deps = memory_deps(store)
    await RUNS["intent_characters"](deps, {})
    store.locked = True
    started_after: dict[int, int] = {}
    orig = production.ScenePipeline.act_built

    async def spy(self, n):
        await orig(self, n)
        started_after[n] = len(self.started)
    monkeypatch.setattr(production.ScenePipeline, "act_built", spy)
    await RUNS["storyline"](deps, {})
    assert started_after[1] == 0          # 第一幕刚建好：选项还没补齐，不能写
    assert started_after[2] > 0           # 第二幕建好：第一幕的场景已经开写（不用等整张地图完成）
    assert all(n.content_status == "ready" for n in store.graph.nodes)


async def test_image_prompt_needs_no_text_model(store):
    deps = memory_deps(store)
    await RUNS["intent_characters"](deps, {})
    store.locked = True
    await RUNS["storyline"](deps, {})
    await RUNS["visual"](deps, {})
    assert all(n.image_status == "ready" for n in store.graph.nodes)
    assert not any(c.agent_node.startswith("visual.prompt_builder") for c in store.calls)


def test_scene_prompt_prefix_is_stable():
    lib = PromptLibrary()
    common = dict(brief="{设定}", characters="[角色卡]", lines_lo=3, lines_hi=7, present="[]", instruction="")
    a, _ = lib.render("story.scene_writer", node='{"id": "n1"}', out_labels="「去」", predecessors="开头", **common)
    b, _ = lib.render("story.scene_writer", node='{"id": "e1", "is_ending": true}', out_labels="（结局）",
                      predecessors="- 「n3」→ 玩家选了「留下」", instruction="写得更悲伤一些",
                      **{k: v for k, v in common.items() if k != "instruction"})
    assert a[0] == b[0]  # 系统提示完全相同
    cut = "—— 以下是本节点 ——"
    assert a[1]["content"].split(cut)[0] == b[1]["content"].split(cut)[0]  # 用户消息的前半段也相同


def test_settings_clamped_and_reach_prompts():
    g = GenerationSettings(characters=[1, 9], acts=7, scenes=[30, 5], endings=[2, 4], depth=[3, 12])
    assert g.characters == [2, 6] and g.acts == 4 and g.scenes == [8, 24] and g.depth[1] <= 10
    assert GenerationSettings().planned_per_act() == [3, 5, 7]  # 默认值等于改造前写死的规模
    two = GenerationSettings(acts=2, scenes=[8, 10], endings=[2, 3])
    plan = two.planned_per_act()
    assert len(plan) == 2 and plan[-1] >= 5
    msgs, _ = PromptLibrary().render(
        "story.plot_planner", brief="b", characters="c", treatment="文字版故事正文", acts=2,
        plan_text="act1 = 3、act2 = 6", scenes_lo=8, scenes_hi=10, endings_lo=2, endings_hi=3, depth_lo=3, depth_hi=5)
    user = msgs[1]["content"]
    assert "正好 2 幕" in user and "<treatment>" in user and "2–3 个结局" in user
