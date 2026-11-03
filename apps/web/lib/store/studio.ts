// 故事工坊状态（工程架构设计 11.4）
// - 编辑：乐观更新 → 调接口 → 成功更新 revision；409 revision_conflict → 重新拉快照，目标仍存在就重放一次
// - 拖动：本地立即生效，防抖 500ms 调 PUT positions（不增加 revision）
// - 撤销 / 重做：最近 20 步，"反向操作再调一次接口"；撞上 409 时清空撤销栈
"use client";
import { create } from "zustand";
import type { StreamEvent } from "@inplay/story-schema";
import { ApiError, characters as charApi, friendly, graph as graphApi, jobs as jobsApi, stories } from "../api";
import { emptyDraft, reduce, type DraftState } from "../graph/reducer";
import { validate, type Report } from "../graph/rules";
import { withDefaults } from "../settings";
import { streamJob } from "../sse/useJobStream";
import type { CharacterProfile, DraftSnapshot, GraphEdge, GraphNode, JobOut, StoryDetail } from "../types";

export type Selection = { kind: "node" | "edge" | "character" | "brief" | "new-character"; id: string } | null;
interface Op { label: string; undo: () => Promise<void>; redo: () => Promise<void> }

interface StudioState extends DraftState {
  storyId: string | null;
  detail: StoryDetail | null;
  loaded: boolean;
  notFound: boolean;
  activeJobs: Record<string, JobOut>;
  selection: Selection;
  undoStack: Op[];
  redoStack: Op[];
  toast: { text: string; tone: "info" | "warn"; at: number } | null;
  streamState: "open" | "retrying" | "closed";
  load: (sid: string) => Promise<void>;
  refresh: () => Promise<void>;
  applyEvent: (ev: StreamEvent) => void;
  watchJob: (job: JobOut | null | undefined, onDone?: (ok: boolean) => void) => void;
  stopAll: () => void;
  select: (s: Selection) => void;
  say: (text: string, tone?: "info" | "warn") => void;
  isGenerating: () => boolean;
  report: (mode?: "full" | "confirm" | "publish") => Report;
  // 图编辑
  addNode: (title: string, pos: { x: number; y: number }) => Promise<GraphNode | null>;
  updateNode: (id: string, patch: Partial<GraphNode> & Record<string, unknown>, opts?: { record?: boolean }) => Promise<void>;
  deleteNode: (id: string) => Promise<void>;
  addEdge: (from: string, to: string, label: string) => Promise<GraphEdge | null>;
  updateEdge: (id: string, patch: { label?: string; to_node?: string }) => Promise<void>;
  deleteEdge: (id: string) => Promise<void>;
  moveNodes: (pos: Record<string, { x: number; y: number }>, record?: boolean) => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  // 角色
  upsertCharacter: (c: CharacterProfile) => void;
  removeCharacter: (id: string) => void;
}

const streams = new Map<string, () => void>();
let posTimer: ReturnType<typeof setTimeout> | null = null;
// 撤销删除会重新创建节点 / 选项（新 id）。旧 id → 新 id 的映射，让更早的撤销步骤仍然能找到对象
const alias: Record<string, string> = {};
export const resolveId = (id: string): string => {
  let cur = id;
  for (let i = 0; i < 20 && alias[cur]; i++) cur = alias[cur];
  return cur;
};
let pendingPos: Record<string, { x: number; y: number }> = {};

export const useStudio = create<StudioState>((set, get) => {
  const isConflict = (e: unknown) => e instanceof ApiError && e.code === "revision_conflict";

  /** 用当前 revision 调接口；409 时重新拉快照再重放一次 */
  async function mutate<T extends { revision: number }>(fn: (rev: number) => Promise<T>, stillValid?: () => boolean): Promise<T | null> {
    try {
      const r = await fn(get().revision);
      set({ revision: Math.max(get().revision, r.revision) });
      return r;
    } catch (e) {
      if (isConflict(e)) {
        set({ undoStack: [], redoStack: [] });
        await get().refresh();
        if (!stillValid || stillValid()) {
          try {
            const r = await fn(get().revision);
            set({ revision: Math.max(get().revision, r.revision) });
            return r;
          } catch (e2) {
            get().say(isConflict(e2) ? "故事已被修改，已刷新到最新" : friendly(e2), "warn");
            await get().refresh();
            return null;
          }
        }
        get().say("故事已被修改，已刷新到最新", "warn");
        return null;
      }
      get().say(friendly(e), "warn");
      await get().refresh();
      return null;
    }
  }

  function record(op: Op) {
    set({ undoStack: [...get().undoStack, op].slice(-20), redoStack: [] });
  }

  function applySnapshot(s: DraftSnapshot) {
    const cur = get();
    const nodes: Record<string, GraphNode> = {};
    for (const n of s.graph.nodes) nodes[n.id] = { ...n, pos: n.pos ?? cur.nodes[n.id]?.pos ?? null };
    const appeared = { ...cur.appeared };
    for (const id of Object.keys(nodes)) appeared[id] ??= 0;
    set({
      detail: s, brief: s.brief, stage: s.stage, revision: s.revision,
      characters: Object.fromEntries(s.characters.map((c) => [c.id!, c])),
      nodes, edges: Object.fromEntries(s.graph.edges.map((e) => [e.id, e])), serverReport: s.report, appeared,
      loaded: true, notFound: false,
    });
  }

  return {
    ...emptyDraft(),
    storyId: null, detail: null, loaded: false, notFound: false, activeJobs: {}, selection: null,
    undoStack: [], redoStack: [], toast: null, streamState: "closed",

    async load(sid) {
      if (get().storyId !== sid) {
        get().stopAll();
        set({ ...emptyDraft(), storyId: sid, detail: null, loaded: false, notFound: false, activeJobs: {}, selection: null, undoStack: [], redoStack: [] });
      }
      try {
        const s = await stories.graph(sid);
        applySnapshot(s);
        for (const j of s.active_jobs) get().watchJob(j);
      } catch (e) {
        if (e instanceof ApiError && e.code === "not_found") set({ notFound: true, loaded: true });
        else get().say(friendly(e), "warn");
      }
    },

    async refresh() {
      const sid = get().storyId;
      if (!sid) return;
      try {
        applySnapshot(await stories.graph(sid));
      } catch (e) {
        get().say(friendly(e), "warn");
      }
    },

    applyEvent(ev) {
      if (ev.type === "treatment_ready") {
        // 文字版故事和头像同时生成：写好就先显示，不用等整个任务结束
        const d = get().detail;
        if (d) set({ detail: { ...d, treatment: { text: ev.text, source: "ai", updated_at: new Date().toISOString() } } });
        return;
      }
      set((s) => reduce(s, ev) as any);
    },

    watchJob(job, onDone) {
      if (!job || streams.has(job.id) || ["done", "failed", "cancelled"].includes(job.status)) return;
      let called = false;
      const finish = (ok: boolean) => { if (!called) { called = true; onDone?.(ok); } };
      set({ activeJobs: { ...get().activeJobs, [job.id]: job } });
      const stop = streamJob(job.id, (ev) => {
        get().applyEvent(ev);
        if (ev.type === "error" && !ev.target) get().say(ev.message, "warn");
        if (ev.type === "done") {
          streams.delete(job.id);
          const aj = { ...get().activeJobs };
          delete aj[job.id];
          set({ activeJobs: aj });
          void get().refresh().then(() => finish((ev as any).status === "done")); // 收到 done 后再拉一次快照，保证最终一致
        }
      }, (st) => {
        if (st === "retrying") set({ streamState: "retrying" });
        else if (st === "open") set({ streamState: "open" });
      });
      streams.set(job.id, stop);
      // 兜底：SSE 连不上时轮询任务状态
      const poll = async () => {
        if (!streams.has(job.id)) return;
        try {
          const j = await jobsApi.get(job.id);
          if (!streams.has(job.id)) return; // 请求期间已经收到 done：不要把旧状态写回去
          if (["done", "failed", "cancelled"].includes(j.status)) {
            setTimeout(() => {
              if (!streams.has(job.id)) return;
              streams.get(job.id)?.();
              streams.delete(job.id);
              const aj = { ...get().activeJobs };
              delete aj[job.id];
              set({ activeJobs: aj });
              void get().refresh().then(() => finish(j.status === "done"));
            }, 4000);
            return;
          }
          set({ activeJobs: { ...get().activeJobs, [job.id]: j } });
        } catch { /* 忽略 */ }
        setTimeout(poll, 8000);
      };
      setTimeout(poll, 8000);
    },

    stopAll() {
      for (const stop of streams.values()) stop();
      streams.clear();
    },

    select: (selection) => set({ selection }),
    say: (text, tone = "info") => set({ toast: { text, tone, at: Date.now() } }),

    isGenerating() {
      return Object.values(get().activeJobs).some((j) => j.system === "storyline");
    },

    report(mode = "full") {
      const s = get();
      return validate({ nodes: Object.values(s.nodes) as any, edges: Object.values(s.edges) }, Object.keys(s.characters), mode,
        withDefaults(s.detail?.settings));
    },

    async addNode(title, pos) {
      const sid = get().storyId!;
      const r = await mutate((revision) => graphApi.addNode(sid, { revision, title, pos }));
      if (!r) return null;
      const node = { ...r.node, pos };
      set({ nodes: { ...get().nodes, [node.id]: node }, appeared: { ...get().appeared, [node.id]: Date.now() } });
      const id0 = node.id;
      record({
        label: "新增节点",
        undo: async () => { await (get() as any).deleteNodeRaw(resolveId(id0)); },
        redo: async () => { const n = await (get() as any).addNodeRaw(title, pos); if (n) alias[resolveId(id0)] = n.id; },
      });
      return node;
    },

    async updateNode(id0, patch, opts = {}) {
      const id = resolveId(id0);
      const prev = get().nodes[id];
      if (!prev) return;
      set({ nodes: { ...get().nodes, [id]: { ...prev, ...(patch as any) } } });
      const r = await mutate((revision) => graphApi.patchNode(id, { ...patch, revision }), () => !!get().nodes[id]);
      if (r) set({ nodes: { ...get().nodes, [id]: { ...r.node, pos: get().nodes[id]?.pos ?? r.node.pos } } });
      if (r && opts.record !== false) {
        const before: Record<string, unknown> = {};
        for (const k of Object.keys(patch)) before[k] = (prev as any)[k];
        record({
          label: "修改节点",
          undo: () => get().updateNode(id, before as any, { record: false }),
          redo: () => get().updateNode(id, patch, { record: false }),
        });
      }
    },

    async deleteNode(id0) {
      const id = resolveId(id0);
      const prev = get().nodes[id];
      if (!prev) return;
      const related = Object.values(get().edges).filter((e) => e.from_node === id || e.to_node === id);
      const nodes = { ...get().nodes };
      delete nodes[id];
      const edges = Object.fromEntries(Object.entries(get().edges).filter(([, e]) => e.from_node !== id && e.to_node !== id));
      set({ nodes, edges, selection: get().selection?.id === id ? null : get().selection });
      const r = await mutate((revision) => graphApi.deleteNode(id, revision), () => true);
      if (!r) return;
      record({
        label: "删除节点",
        undo: async () => {
          const n = await (get() as any).addNodeRaw(prev.title, prev.pos ?? { x: 0, y: 0 });
          if (!n) return;
          alias[id] = n.id;
          if (prev.narration || prev.lines?.length || prev.is_ending)
            await get().updateNode(n.id, { narration: prev.narration, lines: prev.lines, is_ending: prev.is_ending, ending_type: prev.ending_type, character_ids: prev.character_ids } as any, { record: false });
          for (const e of related) {
            const from = resolveId(e.from_node);
            const to = resolveId(e.to_node);
            if (get().nodes[from] && get().nodes[to]) {
              const ne = await (get() as any).addEdgeRaw(from, to, e.label);
              if (ne) alias[e.id] = ne.id;
            }
          }
        },
        redo: async () => { await (get() as any).deleteNodeRaw(resolveId(id)); },
      });
    },

    async addEdge(from, to, label) {
      const sid = get().storyId!;
      const r = await mutate((revision) => graphApi.addEdge(sid, { revision, from_node: from, to_node: to, label }),
        () => !!get().nodes[from] && !!get().nodes[to]);
      if (!r) return null;
      set({ edges: { ...get().edges, [r.edge.id]: r.edge } });
      const id0 = r.edge.id;
      record({
        label: "新增选项",
        undo: async () => { await (get() as any).deleteEdgeRaw(resolveId(id0)); },
        redo: async () => {
          const e = await (get() as any).addEdgeRaw(resolveId(from), resolveId(to), label);
          if (e) alias[resolveId(id0)] = e.id;
        },
      });
      return r.edge;
    },

    async updateEdge(id0, patch) {
      const id = resolveId(id0);
      const prev = get().edges[id];
      if (!prev) return;
      set({ edges: { ...get().edges, [id]: { ...prev, ...patch } } });
      const r = await mutate((revision) => graphApi.patchEdge(id, { ...patch, revision }), () => !!get().edges[id]);
      if (r) {
        set({ edges: { ...get().edges, [id]: r.edge } });
        const before = { label: patch.label !== undefined ? prev.label : undefined, to_node: patch.to_node !== undefined ? prev.to_node : undefined };
        record({
          label: "修改选项",
          undo: async () => { await (get() as any).updateEdgeRaw(id, before); },
          redo: async () => { await (get() as any).updateEdgeRaw(id, patch); },
        });
      }
    },

    async deleteEdge(id0) {
      const id = resolveId(id0);
      const prev = get().edges[id];
      if (!prev) return;
      const edges = { ...get().edges };
      delete edges[id];
      set({ edges, selection: get().selection?.id === id ? null : get().selection });
      const r = await mutate((revision) => graphApi.deleteEdge(id, revision), () => true);
      if (r) {
        record({
          label: "删除选项",
          undo: async () => {
            const e = await (get() as any).addEdgeRaw(resolveId(prev.from_node), resolveId(prev.to_node), prev.label);
            if (e) alias[id] = e.id;
          },
          redo: async () => { await (get() as any).deleteEdgeRaw(resolveId(id)); },
        });
      }
    },

    moveNodes(pos, rec = true) {
      const before: Record<string, { x: number; y: number }> = {};
      const nodes = { ...get().nodes };
      for (const [id, p] of Object.entries(pos)) {
        if (!nodes[id]) continue;
        if (nodes[id].pos) before[id] = nodes[id].pos as any;
        nodes[id] = { ...nodes[id], pos: p };
        pendingPos[id] = p;
      }
      set({ nodes });
      if (posTimer) clearTimeout(posTimer);
      posTimer = setTimeout(() => {
        const batch = Object.entries(pendingPos).map(([node_id, p]) => ({ node_id, x: p.x, y: p.y }));
        pendingPos = {};
        const sid = get().storyId;
        if (sid && batch.length) graphApi.positions(sid, batch).catch(() => undefined);
      }, 500);
      if (rec && Object.keys(before).length)
        record({ label: "移动节点", undo: async () => get().moveNodes(before, false), redo: async () => get().moveNodes(pos, false) });
    },

    async undo() {
      const op = get().undoStack.at(-1);
      if (!op) return;
      set({ undoStack: get().undoStack.slice(0, -1) });
      await op.undo();
      set({ redoStack: [...get().redoStack, op].slice(-20) });
    },

    async redo() {
      const op = get().redoStack.at(-1);
      if (!op) return;
      set({ redoStack: get().redoStack.slice(0, -1) });
      await op.redo();
      set({ undoStack: [...get().undoStack, op].slice(-20) });
    },

    upsertCharacter(c) {
      set({ characters: { ...get().characters, [c.id!]: c } });
    },
    removeCharacter(id) {
      const cs = { ...get().characters };
      delete cs[id];
      set({ characters: cs, selection: null });
    },

    // —— 撤销 / 重做用的"原始"操作：不再入撤销栈 ——
    ...({
      async addNodeRaw(title: string, pos: { x: number; y: number }) {
        const sid = get().storyId!;
        const r = await mutate((revision) => graphApi.addNode(sid, { revision, title, pos }));
        if (!r) return null;
        set({ nodes: { ...get().nodes, [r.node.id]: { ...r.node, pos } } });
        return r.node;
      },
      async deleteNodeRaw(id: string) {
        const nodes = { ...get().nodes };
        delete nodes[id];
        set({ nodes, edges: Object.fromEntries(Object.entries(get().edges).filter(([, e]) => e.from_node !== id && e.to_node !== id)) });
        await mutate((revision) => graphApi.deleteNode(id, revision), () => true);
      },
      async addEdgeRaw(from: string, to: string, label: string) {
        const sid = get().storyId!;
        const r = await mutate((revision) => graphApi.addEdge(sid, { revision, from_node: from, to_node: to, label }));
        if (!r) return null;
        set({ edges: { ...get().edges, [r.edge.id]: r.edge } });
        return r.edge;
      },
      async deleteEdgeRaw(id: string) {
        const edges = { ...get().edges };
        delete edges[id];
        set({ edges });
        await mutate((revision) => graphApi.deleteEdge(id, revision), () => true);
      },
      async updateEdgeRaw(id: string, patch: { label?: string; to_node?: string }) {
        const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
        const r = await mutate((revision) => graphApi.patchEdge(id, { ...clean, revision }), () => !!get().edges[id]);
        if (r) set({ edges: { ...get().edges, [id]: r.edge } });
      },
    } as any),
  } as StudioState;
});

export const studio = () => useStudio.getState() as StudioState & {
  addNodeRaw: (t: string, p: { x: number; y: number }) => Promise<GraphNode | null>;
  addEdgeRaw: (a: string, b: string, l: string) => Promise<GraphEdge | null>;
};

void charApi;
