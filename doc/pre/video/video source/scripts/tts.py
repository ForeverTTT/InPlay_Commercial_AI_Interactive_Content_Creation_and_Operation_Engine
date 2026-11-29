"""英文配音：用微软 Edge 语音合成（免费）按镜头生成 13 段 MP3，并据此排出整片时间轴。
- 全片统一语速（RATE），保证声音自然一致；
- 每个镜头时长 = max(设计稿里的时长, 这段配音 + 前后留白)，所以总长会比 60 秒略长一点；
- 同时记录每个词的起止时间，用来切英文字幕。
输出：public/vo/sNN.mp3 和 src/intro/timeline.json
用法：python scripts/tts.py
"""
import asyncio, json, os
import edge_tts

VOICE = "en-US-AvaMultilingualNeural"
RATE = "+15%"
FPS = 30
HERE = os.path.dirname(os.path.abspath(__file__))
VO_DIR = os.path.join(HERE, "..", "public", "vo")
TIMELINE = os.path.join(HERE, "..", "src", "intro", "timeline.json")

# (镜头, 设计稿时长秒, 配音) —— 与设计稿第 4、6 节一致
LINES = [
    (1, 4.0, "Every year, your team clicks through the same training slides. Read. Signed. Passed."),
    (2, 3.5, "But when a real decision comes, will they get it right?"),
    (3, 2.5, "Meet InPlay — the AI-native studio for interactive stories."),
    (4, 4.0, "Built for compliance training — and just as ready for onboarding, city tours and brand stories."),
    (5, 7.0, "Type one sentence and attach your policies. AI reads your intent, writes the brief, and casts every character — portraits included."),
    (6, 6.0, "Then it builds a branching storyline, act by act, and paints a cinematic scene for every moment."),
    (7, 3.0, "Change anything, anytime. Five minutes later, you're playtesting."),
    (8, 5.0, "Your people don't read the rules — they live them. Every choice has a consequence."),
    (9, 5.0, "Make the wrong call, and InPlay shows exactly which policy was broken — word for word."),
    (10, 6.0, "Upload your handbook once. It becomes a knowledge base, so every verdict is grounded in your own source."),
    (11, 5.0, "Once it's live, see where people hesitate, which paths they take, and where they drop out."),
    (12, 5.0, "Reports pinpoint the rules your team keeps missing — and AI suggests the fix."),
    (13, 4.0, "Stop training for the test. Start training for the moment. InPlay."),
]
LEAD = 0.15   # 镜头开始后多久开始念
TAIL = 0.35   # 念完后到下一个镜头的留白
END_HOLD = 2.2  # 最后一个镜头念完后，字标和团队信息再停留多久


async def synth(text: str, path: str):
    comm = edge_tts.Communicate(text, VOICE, rate=RATE, boundary="WordBoundary")
    words, chunks = [], []
    async for m in comm.stream():
        if m["type"] == "audio":
            chunks.append(m["data"])
        elif m["type"] == "WordBoundary":
            words.append({"t": m["offset"] / 1e7, "d": m["duration"] / 1e7, "w": m["text"]})
    with open(path, "wb") as f:
        f.write(b"".join(chunks))
    return words


async def main():
    os.makedirs(VO_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(TIMELINE), exist_ok=True)
    shots, cursor = [], 0
    for shot, design, text in LINES:
        words = await synth(text, os.path.join(VO_DIR, f"s{shot:02d}.mp3"))
        speech = words[-1]["t"] + words[-1]["d"]
        need = LEAD + speech + (END_HOLD if shot == 13 else TAIL)
        dur = max(round(design * FPS), int(need * FPS + 0.999))
        shots.append({
            "shot": shot, "from": cursor, "frames": dur, "text": text,
            "vo": {"src": f"vo/s{shot:02d}.mp3", "from": cursor + round(LEAD * FPS), "speech": round(speech, 2)},
            # 每个词相对配音开始的帧，字幕按这个出现
            "words": [{"w": w["w"], "at": round(w["t"] * FPS), "end": round((w["t"] + w["d"]) * FPS)} for w in words],
        })
        print(f"s{shot:02d} speech {speech:.2f}s  shot {dur / FPS:.2f}s (design {design}s)")
        cursor += dur
    with open(TIMELINE, "w", encoding="utf-8") as f:
        json.dump({"fps": FPS, "total": cursor, "voice": VOICE, "rate": RATE, "shots": shots}, f, ensure_ascii=False, indent=1)
    print(f"total {cursor / FPS:.2f}s ({cursor} frames)")


asyncio.run(main())
