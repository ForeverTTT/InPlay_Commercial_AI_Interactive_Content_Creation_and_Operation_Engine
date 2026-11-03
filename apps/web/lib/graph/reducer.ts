// 事件 → 状态（工程架构设计 11.4）：纯函数，按实体 id 合并去重（同一个事件收到两次结果不变）
import type { StreamEvent } from "@inplay/story-schema";
import type { CharacterProfile, GraphEdge, GraphNode, Stage, StoryBrief, ValidationReport } from "../types";

export interface DraftState {
  brief: StoryBrief | null;
  stage: Stage;
  revision: number;
  characters: Record<string, CharacterProfile>;
  nodes: Record<string, GraphNode>;
  edges: Record<string, GraphEdge>;
  serverReport: ValidationReport | null;
  progress: Record<string, { step?: string; label?: string; done?: number; total?: number }>;
  /** 每个任务里各步骤的最新进度和第一次出现的时间（等待界面的清单和剩余时间用） */
  steps: Record<string, Record<string, StepProgress>>;
  errors: { job_id: string; code: string; message: string; target: string | null; at: number }[];
  appeared: Record<string, number>; // 节点首次出现的时间（用于依次浮现的动画）
}

/** since：这一步第一次出现的时间；at：最近一次更新的时间（例如开始建第几幕） */
export interface StepProgress { label?: string; done?: number; total?: number; since: number; at: number }

export function emptyDraft(): DraftState {
  return { brief: null, stage: "idea", revision: 0, characters: {}, nodes: {}, edges: {}, serverReport: null,
    progress: {}, steps: {}, errors: [], appeared: {} };
}

export function reduce(s: DraftState, ev: StreamEvent): DraftState {
  const rev = (ev as any).revision as number | null | undefined;
  const next: DraftState = { ...s, revision: rev && rev > s.revision ? rev : s.revision };
  switch (ev.type) {
    case "brief_ready":
      return { ...next, brief: ev.brief as StoryBrief };
    case "character_added":
    case "character_updated": {
      const c = ev.character as CharacterProfile;
      if (!c.id) return next;
      const prev = s.characters[c.id];
      return { ...next, characters: { ...s.characters, [c.id]: { ...c, avatar_url: c.avatar_url ?? prev?.avatar_url ?? null } } };
    }
    case "avatar_ready": {
      const c = s.characters[ev.id];
      if (!c) return next;
      return { ...next, characters: { ...s.characters, [ev.id]: { ...c, avatar_url: ev.url } } };
    }
    case "node_added":
    case "node_content": {
      const n = ev.node as GraphNode;
      const prev = s.nodes[n.id];
      const merged: GraphNode = { ...n, pos: prev?.pos ?? n.pos ?? null };
      const appeared = prev ? s.appeared : { ...s.appeared, [n.id]: Date.now() };
      return { ...next, nodes: { ...s.nodes, [n.id]: merged }, appeared };
    }
    case "edge_added": {
      const e = ev.edge as GraphEdge;
      return { ...next, edges: { ...s.edges, [e.id]: e } };
    }
    case "node_removed": {
      if (!s.nodes[ev.id]) return next;
      const nodes = { ...s.nodes };
      delete nodes[ev.id];
      const edges = Object.fromEntries(Object.entries(s.edges).filter(([, e]) => e.from_node !== ev.id && e.to_node !== ev.id));
      return { ...next, nodes, edges };
    }
    case "edge_removed": {
      if (!s.edges[ev.id]) return next;
      const edges = { ...s.edges };
      delete edges[ev.id];
      return { ...next, edges };
    }
    case "image_ready": {
      const n = s.nodes[ev.id];
      if (!n) return next;
      return { ...next, nodes: { ...s.nodes, [ev.id]: { ...n, image_url: ev.url, image_status: "ready" } } };
    }
    case "validation":
      return { ...next, serverReport: ev.report as ValidationReport };
    case "progress": {
      const job = s.steps[ev.job_id] ?? {};
      const now = Date.now();
      const step = { label: ev.label, done: ev.done, total: ev.total, since: job[ev.step]?.since ?? now, at: now };
      return { ...next, progress: { ...s.progress, [ev.job_id]: { step: ev.step, label: ev.label, done: ev.done, total: ev.total } },
        steps: { ...s.steps, [ev.job_id]: { ...job, [ev.step]: step } } };
    }
    case "stage_changed":
      return { ...next, stage: ev.stage as Stage };
    case "error":
      return { ...next, errors: [...s.errors, { job_id: ev.job_id, code: ev.code, message: ev.message, target: ev.target ?? null, at: Date.now() }].slice(-20) };
    default:
      return next;
  }
}
