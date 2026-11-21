"""角色身份头：外貌描述开头的“性别｜年龄｜族裔”进头像和场景图提示词的最前面；没有身份头时按名字兜底。"""
from inplay_engine.contracts import CharacterProfile
from inplay_engine.systems.characters.nodes import avatar_prompt
from inplay_engine.systems.common import identity_negative, identity_of, person_line
from inplay_engine.testing import MemoryStoryStore, memory_deps
from inplay_engine.tools.prompts import PromptLibrary


def _c(name: str, appearance: str, role: str = "学长") -> CharacterProfile:
    return CharacterProfile(key="c1", name=name, role=role, appearance=appearance)


def test_identity_head_parsed_with_or_without_period():
    a = identity_of(_c("王思远", "男｜26 岁｜中国人，东亚面孔。短发，黑框眼镜"))
    assert (a.gender, a.age, a.ethnicity, a.rest) == ("男", "26 岁", "中国人，东亚面孔", "短发，黑框眼镜")
    b = identity_of(_c("Hanna Müller", "女性|52岁|德国人，欧洲面孔。灰色短发", "房东"))
    assert (b.gender, b.ethnicity) == ("女", "德国人，欧洲面孔") and not b.east_asian
    c = identity_of(_c("王思远", "男｜26 岁｜中国人，短发，戴眼镜"))
    assert c.ethnicity == "中国人" and c.rest.startswith("短发")


def test_fallback_by_name_when_head_missing():
    assert identity_of(_c("林夏", "短发，白衬衫")).east_asian       # 中文名 → 华人、东亚面孔
    assert identity_of(_c("Tom", "金色卷发")).text() == ""          # 外文名：不猜
    assert person_line(_c("林夏", "短发，白衬衫")).startswith("林夏（华人，东亚面孔")


def test_identity_goes_first_in_avatar_prompt():
    store = MemoryStoryStore(idea="一个刚到德国的留学生")
    deps = memory_deps(store)
    import asyncio

    from inplay_engine.orchestrator.runs import RUNS
    asyncio.run(RUNS["intent_characters"](deps, {}))
    brief = store.briefs[-1]
    c = _c("王思远", "男｜26 岁｜中国人，东亚面孔。短发，黑框眼镜")
    p = avatar_prompt(brief, c)
    assert p.startswith("人物：王思远（男，26 岁，中国人，东亚面孔）")
    assert identity_negative([c]) == "欧美面孔、金发、蓝眼睛"
    assert identity_negative([_c("Hanna", "女｜52 岁｜德国人。灰发")]) == ""


def test_writer_prompt_requires_identity_head():
    msgs, v = PromptLibrary().render("characters.writer", brief="b", plan="[]", slot="{}")
    system = msgs[0]["content"]
    assert "身份头" in system and "性别｜年龄｜族裔" in system and v == "v3"
