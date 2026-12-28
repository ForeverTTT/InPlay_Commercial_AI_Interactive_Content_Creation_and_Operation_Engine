// lib/tracking/tracker.ts：埋点 SDK 单元测试（工程架构设计 11.8）
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/api", () => ({
  play: {
    start: vi.fn(),
    events: vi.fn(),
    beaconEvents: vi.fn(),
    end: vi.fn(),
  },
}));

import { play } from "../lib/api";
import { Tracker } from "../lib/tracking/tracker";

const mockedPlay = play as unknown as {
  start: ReturnType<typeof vi.fn>;
  events: ReturnType<typeof vi.fn>;
  beaconEvents: ReturnType<typeof vi.fn>;
  end: ReturnType<typeof vi.fn>;
};

function makeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
}

const VERSION = "v-1";

function setupSession(id = "s-1") {
  mockedPlay.start.mockResolvedValue({ session_id: id });
  mockedPlay.events.mockResolvedValue({ accepted: 1, duplicates: 0 });
  mockedPlay.beaconEvents.mockReturnValue(true);
  mockedPlay.end.mockResolvedValue(undefined);
}

async function startTracker() {
  const t = new Tracker({ storyId: "st-1", versionId: VERSION, source: "direct" });
  await t.start();
  await t.flush();
  mockedPlay.events.mockClear();
  return t;
}

describe("Tracker 埋点 SDK", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date", "performance"] });
    setupSession();
    vi.stubGlobal("localStorage", makeStorage());
    vi.stubGlobal("window", new EventTarget());
    const doc = new EventTarget() as EventTarget & { visibilityState: string };
    doc.visibilityState = "visible";
    vi.stubGlobal("document", doc);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("开局上报 session_start，重复进入同一节点不重复发 node_enter", async () => {
    const t = new Tracker({ storyId: "st-1", versionId: VERSION, source: "direct" });
    await t.start();
    expect(mockedPlay.start).toHaveBeenCalledTimes(1);

    t.enterNode("n1");
    t.enterNode("n1"); // 重复进入同一节点：忽略
    t.enterNode("n2");
    await t.flush();

    const batch = mockedPlay.events.mock.calls[0][1] as Array<{ type: string; node_id?: string; seq: number }>;
    expect(batch.map((e) => e.type)).toEqual(["session_start", "node_enter", "node_enter"]);
    expect(batch.map((e) => e.seq)).toEqual([1, 2, 3]);
    t.dispose();
  });

  it("队列满 20 条时自动触发批量上报", async () => {
    const t = await startTracker();
    for (let i = 1; i <= 20; i++) t.enterNode(`n${i}`); // 连续 20 条 node_enter 达到批量阈值
    expect(mockedPlay.events).toHaveBeenCalledTimes(1);
    expect((mockedPlay.events.mock.calls[0][1] as unknown[]).length).toBe(20);
    t.dispose();
  });

  it("上报失败时批次原样塞回队列，重试保持相同 event_id 便于服务端去重", async () => {
    const t = await startTracker();
    t.enterNode("n1");
    t.choose("n1", "e1");
    const before = mockedPlay.events.mock.calls;
    expect(before.length).toBe(0); // 未到 20 条、未到 5 秒定时器，尚未上报

    mockedPlay.events.mockRejectedValueOnce(new Error("network down"));
    await t.flush();
    expect(mockedPlay.events).toHaveBeenCalledTimes(1);
    const firstBatch = mockedPlay.events.mock.calls[0][1];

    await t.flush();
    expect(mockedPlay.events).toHaveBeenCalledTimes(2);
    expect(mockedPlay.events.mock.calls[1][1]).toEqual(firstBatch);
    t.dispose();
  });

  it("choose 上报停留时长和判分结果，但不上传玩家原文", async () => {
    const t = await startTracker();
    vi.advanceTimersByTime(3500);
    t.choose("n1", "e_bad", { passed: false, hits: ["不得", "转交"] });
    await t.flush();

    const batch = mockedPlay.events.mock.calls[0][1] as Array<Record<string, unknown>>;
    expect(batch[0].type).toBe("node_exit");
    expect(batch[0].dwell_ms).toBe(3500);
    expect(batch[1]).toMatchObject({ type: "choice", node_id: "n1", edge_id: "e_bad", meta: { passed: false, hits: ["不得", "转交"] } });
    expect(JSON.stringify(batch)).not.toContain("answer");
    expect(JSON.stringify(batch)).not.toContain("text");
    t.dispose();
  });

  it("30 天内未结束的同版本进度可续玩，且不重复上报当前场景 node_enter", async () => {
    const first = await startTracker();
    first.enterNode("n1");
    first.enterNode("n2");
    await first.pause();
    first.dispose();

    mockedPlay.start.mockClear();
    mockedPlay.events.mockClear();
    const resumed = new Tracker({ storyId: "st-1", versionId: VERSION, source: "direct" });
    await resumed.start();
    expect(mockedPlay.start).not.toHaveBeenCalled(); // 复用旧会话，不开新局
    expect(resumed.resumedPath).toEqual(["n1", "n2"]);

    resumed.enterNode("n2"); // 回到的还是上次停留的场景
    resumed.enterNode("n3");
    await resumed.flush();
    const types = mockedPlay.events.mock.calls.flatMap((c) => (c[1] as Array<{ type: string }>).map((e) => e.type));
    expect(types).toEqual(["node_enter"]); // 只有新场景 n3
    resumed.dispose();
  });

  it("到达结局后标记本局已结束，之后打开页面不会恢复成未完成局", async () => {
    const t = await startTracker();
    t.enterNode("n1");
    t.reachEnding("end1");
    await t.flush();
    t.dispose();

    expect(Tracker.resumable(VERSION)).toBeNull();
  });

  it("rewind 开启带 parent_session_id 的回退局，并从分岔点接着记且不重复发分岔点 node_enter", async () => {
    const t = await startTracker();
    t.enterNode("n1");
    t.enterNode("n2");
    t.enterNode("end1");
    mockedPlay.events.mockClear();
    mockedPlay.start.mockResolvedValueOnce({ session_id: "s-2" });

    await t.rewind("n1", ["n1"]);
    t.enterNode("n1"); // 回到分岔节点本身：不重复发 node_enter
    t.enterNode("n2_alt");
    await t.flush();

    expect(mockedPlay.start).toHaveBeenCalledWith("st-1", VERSION, "direct", { parent_session_id: "s-1", branch_node_id: "n1" });
    // 调用顺序上 rewind 先 flush 旧队列再开新局，过滤出新会话的事件
    const newSessionCalls = mockedPlay.events.mock.calls.filter((c) => c[0] === "s-2").flatMap((c) => c[1] as Array<{ type: string; node_id?: string }>);
    expect(newSessionCalls.map((e) => e.type)).toEqual(["session_start", "node_enter"]);
    expect(newSessionCalls[1].node_id).toBe("n2_alt");
    t.dispose();
  });

  it("restart 将原局标记为结束（abandoned）并开启全新会话", async () => {
    const t = await startTracker();
    t.enterNode("n1");
    mockedPlay.start.mockResolvedValueOnce({ session_id: "s-new" });

    await t.restart();
    expect(mockedPlay.end).toHaveBeenCalledWith("s-1");
    expect(mockedPlay.start).toHaveBeenCalledTimes(2);
    expect(t.sessionId).toBe("s-new");
    expect(t.resumedPath).toEqual([]);
    t.dispose();
  });

  it("dispose 用 sendBeacon 兜底发送剩余队列，且销毁后不再接收新事件", async () => {
    const t = await startTracker();
    t.enterNode("n1");
    t.dispose();
    expect(mockedPlay.beaconEvents).toHaveBeenCalledTimes(1);

    t.enterNode("n2");
    await t.flush();
    expect(mockedPlay.events).not.toHaveBeenCalled();
    expect(mockedPlay.beaconEvents).toHaveBeenCalledTimes(1);
  });
});
