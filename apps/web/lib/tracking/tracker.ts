// 埋点 SDK（工程架构设计 11.8）。试玩模式不创建 Tracker。
// - 进度存在 localStorage：同一版本、30 天内、还没结束的局都能继续（暂停退出、刷新、关掉浏览器后回来），否则新建
// - 队列满 20 条或每 5 秒 flush；页面变为 hidden 时用 sendBeacon 发出剩余事件
// - heartbeat 每 15 秒一次，只在页面可见时发
// - 结局页"回到上一个分岔点"：rewind() 开一局回退局（带原来那一局和分岔节点），路线从分岔点接着记
import { play } from "../api";
import { newEventId } from "../identity/identity";

type Ev = { event_id: string; type: string; node_id?: string; edge_id?: string; seq: number; dwell_ms?: number; client_ts: string; meta?: { passed: boolean; hits: string[] } };
interface Saved { sid: string; seq: number; path: string[]; at: number; ended?: boolean }

const RESUME_MS = 30 * 24 * 60 * 60 * 1000;

export class Tracker {
  sessionId: string | null = null;
  private seq = 0;
  private queue: Ev[] = [];
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private hbTimer: ReturnType<typeof setInterval> | null = null;
  private enteredAt = 0;
  private current: string | null = null;
  private path: string[] = [];
  private disposed = false;
  resumedPath: string[] = [];

  constructor(private opts: { storyId: string; versionId: string; source: string }) {}

  /** 同一版本、30 天内、还没结束的会话：返回走过的路径（暂停退出或刷新后继续同一局） */
  static resumable(versionId: string): string[] | null {
    try {
      const raw = localStorage.getItem(`inplay.session.${versionId}`);
      const s: Saved | null = raw ? JSON.parse(raw) : null;
      return s && !s.ended && Date.now() - s.at < RESUME_MS && s.path?.length ? s.path : null;
    } catch {
      return null;
    }
  }

  private key() {
    return `inplay.session.${this.opts.versionId}`;
  }

  private save(extra: Partial<Saved> = {}) {
    if (!this.sessionId) return;
    try {
      localStorage.setItem(this.key(), JSON.stringify({ sid: this.sessionId, seq: this.seq, path: this.path, at: Date.now(), ...extra }));
    } catch { /* localStorage 不可用就不恢复 */ }
  }

  async start(rewind?: { parent_session_id: string; branch_node_id: string }): Promise<void> {
    this.resumedPath = [];
    if (!rewind) try {
      const raw = localStorage.getItem(this.key());
      const s: Saved | null = raw ? JSON.parse(raw) : null;
      if (s && !s.ended && Date.now() - s.at < RESUME_MS) {
        this.sessionId = s.sid;
        this.seq = s.seq;
        this.path = s.path ?? [];
        this.resumedPath = [...this.path];
        // 继续同一局：当前节点已经上报过 node_enter，不重复上报
        this.current = this.path.at(-1) ?? null;
        this.enteredAt = performance.now();
      }
    } catch { /* 忽略 */ }
    if (!this.sessionId) {
      const r = await play.start(this.opts.storyId, this.opts.versionId, this.opts.source, rewind);
      this.sessionId = r.session_id;
      this.seq = 0;
      if (!rewind) this.path = [];
      this.push({ type: "session_start" });
    }
    this.save();
    this.flushTimer = setInterval(() => void this.flush(), 5000);
    this.hbTimer = setInterval(() => {
      if (document.visibilityState === "visible" && this.current) this.push({ type: "heartbeat", node_id: this.current });
    }, 15000);
    document.addEventListener("visibilitychange", this.onHide);
    window.addEventListener("pagehide", this.onPageHide);
  }

  private onHide = () => {
    if (document.visibilityState === "hidden") this.beacon();
  };
  private onPageHide = () => this.beacon();

  private push(e: Omit<Ev, "event_id" | "seq" | "client_ts">) {
    if (this.disposed) return;
    this.seq += 1;
    this.queue.push({ ...e, event_id: newEventId(), seq: this.seq, client_ts: new Date().toISOString() } as Ev);
    this.save();
    if (this.queue.length >= 20) void this.flush();
  }

  enterNode(nodeId: string) {
    if (this.current === nodeId) return;
    this.current = nodeId;
    this.enteredAt = performance.now();
    this.path.push(nodeId);
    this.push({ type: "node_enter", node_id: nodeId });
  }

  /** meta：填写题的判分结果 {passed, hits}（不含玩家写的原文） */
  choose(nodeId: string, edgeId: string, meta?: { passed: boolean; hits: string[] }) {
    this.push({ type: "node_exit", node_id: nodeId, dwell_ms: Math.round(performance.now() - this.enteredAt) });
    this.push({ type: "choice", node_id: nodeId, edge_id: edgeId, ...(meta ? { meta } : {}) });
  }

  reachEnding(nodeId: string) {
    this.push({ type: "ending_reach", node_id: nodeId });
    this.save({ ended: true });
    void this.flush();
  }

  async flush(): Promise<void> {
    if (!this.sessionId || !this.queue.length) return;
    const batch = this.queue.splice(0, 50);
    try {
      await play.events(this.sessionId, batch);
    } catch {
      this.queue.unshift(...batch); // 下次再发；event_id 去重，重复上报没关系
    }
  }

  private beacon() {
    if (!this.sessionId || !this.queue.length) return;
    const batch = this.queue.splice(0, 50);
    if (!play.beaconEvents(this.sessionId, batch)) this.queue.unshift(...batch);
  }

  /** 回到上一个分岔点：原来那一局已经到达结局，开一局回退局；服务端把路线截到分岔点，这里也从分岔点接着记 */
  async rewind(branchNodeId: string, prefix: string[]): Promise<void> {
    const parent = this.sessionId;
    // 先把当前节点设成分岔点：回到那一幕时不再重复上报 node_enter
    this.current = branchNodeId;
    this.enteredAt = performance.now();
    await this.flush();
    try {
      localStorage.removeItem(this.key());
    } catch { /* 忽略 */ }
    this.stopTimers();
    this.sessionId = null;
    this.path = [...prefix];
    await this.start(parent ? { parent_session_id: parent, branch_node_id: branchNodeId } : undefined);
  }

  /** "再玩一次 / 重新开始"：结束这一局（记为放弃，不算流失），再开一局新的 */
  async restart(): Promise<void> {
    await this.flush();
    const old = this.sessionId;
    try {
      localStorage.removeItem(this.key());
    } catch { /* 忽略 */ }
    if (old) await play.end(old).catch(() => undefined);
    this.sessionId = null;
    this.current = null;
    this.path = [];
    this.stopTimers();
    await this.start();
  }

  private stopTimers() {
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.hbTimer) clearInterval(this.hbTimer);
    document.removeEventListener("visibilitychange", this.onHide);
    window.removeEventListener("pagehide", this.onPageHide);
  }

  /** 暂停并退出：把排队的事件发出去，进度留在本机，下次打开可以继续 */
  async pause(): Promise<void> {
    this.save();
    await this.flush();
  }

  /** 放弃本机保存的进度（从头开始） */
  static forget(versionId: string) {
    try { localStorage.removeItem(`inplay.session.${versionId}`); } catch { /* 忽略 */ }
  }

  dispose() {
    this.beacon();
    this.stopTimers();
    this.disposed = true;
  }
}
