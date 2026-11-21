// 每个模块导出强类型函数（工程架构设计 11.2）
import type {
  CharacterProfile, CommunityCard, DraftSnapshot, EdgeRow, GenerationSettings, GraphEdge, GraphNode, JobOut, MapData, MyJob, MyPlay, MyStory,
  NodeRow, Overview, Playable, PlayProgress, PublishCheck, Range, StoryDetail, Summary, ValidationReport, VersionOut, Visibility,
  Interaction, KbChunk, KbDocument, KbOutline, KnowledgeBase, KnowledgePreview, StoryKnowledgeItem, TrainingReportOut, Verdict,
} from "../types";
import { api, beacon } from "./client";

export { ApiError, friendly } from "./client";

const q = (o: Record<string, string | number | undefined | null>) => {
  const s = Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&");
  return s ? `?${s}` : "";
};

export interface AuthUser { id: string; username: string; nickname: string; email: string | null }

export const auth = {
  me: () => api<{ user: AuthUser | null }>("/auth/me"),
  sendCode: (email: string, purpose: "register" | "reset") =>
    api<{ sent: boolean; dev_code?: string }>("/auth/email-code", { method: "POST", json: { email, purpose } }),
  register: (body: { username: string; email: string; code: string; password: string; claim_guest_id?: string | null }) =>
    api<{ user: AuthUser }>("/auth/register", { method: "POST", json: body }),
  login: (login: string, password: string) => api<{ user: AuthUser }>("/auth/login", { method: "POST", json: { login, password } }),
  logout: () => api<void>("/auth/logout", { method: "POST" }),
  reset: (email: string, code: string, password: string) =>
    api<{ ok: boolean }>("/auth/password/reset", { method: "POST", json: { email, code, password } }),
};

export const me = {
  get: () => api<{ id: string; nickname: string; username: string }>("/me"),
  patch: (nickname: string) => api<{ id: string; nickname: string }>("/me", { method: "PATCH", json: { nickname } }),
  stories: () => api<MyStory[]>("/me/stories"),
  plays: () => api<MyPlay[]>("/me/plays"),
};

export const stories = {
  create: (idea: string, settings?: GenerationSettings, knowledge?: StoryKnowledgeItem[]) =>
    api<{ story: { id: string; idea: string }; job: JobOut }>("/stories", {
      method: "POST", json: { idea, settings, knowledge: knowledge?.length ? { items: knowledge.map(({ kb_id, point_ids }) => ({ kb_id, point_ids })) } : undefined } }),
  /** 生成参数：随时可改，从下一次生成开始生效 */
  putSettings: (id: string, settings: GenerationSettings) => api<StoryDetail>(`/stories/${id}/settings`, { method: "PUT", json: { settings } }),
  /** 文字版故事：作者修改 / 按当前角色重写 */
  putTreatment: (id: string, text: string) => api<StoryDetail>(`/stories/${id}/treatment`, { method: "PUT", json: { text } }),
  regenerateTreatment: (id: string) => api<{ job: JobOut }>(`/stories/${id}/treatment/regenerate`, { method: "POST" }),
  get: (id: string) => api<StoryDetail>(`/stories/${id}`),
  patch: (id: string, patch: Partial<{ title: string; logline: string; tone: string; art_style: string; visibility: Visibility; last_step: string }>) =>
    api<StoryDetail>(`/stories/${id}`, { method: "PATCH", json: patch }),
  remove: (id: string) => api<void>(`/stories/${id}`, { method: "DELETE" }),
  graph: (id: string) => api<DraftSnapshot>(`/stories/${id}/graph`),
};

export const characters = {
  create: (sid: string, data: Partial<CharacterProfile>) => api<CharacterProfile>(`/stories/${sid}/characters`, { method: "POST", json: data }),
  patch: (cid: string, data: Partial<CharacterProfile>) => api<CharacterProfile>(`/characters/${cid}`, { method: "PATCH", json: data }),
  remove: (cid: string) => api<void>(`/characters/${cid}`, { method: "DELETE" }),
  complete: (cid: string) => api<JobOut>(`/characters/${cid}/complete`, { method: "POST" }),
  avatar: (cid: string) => api<JobOut>(`/characters/${cid}/avatar`, { method: "POST" }),
  regenerate: (sid: string) => api<JobOut>(`/stories/${sid}/characters/regenerate`, { method: "POST" }),
  confirm: (sid: string) => api<{ story: StoryDetail; job: JobOut | null }>(`/stories/${sid}/characters/confirm`, { method: "POST" }),
};

export const graph = {
  addNode: (sid: string, body: { revision: number; title: string; pos?: { x: number; y: number }; is_ending?: boolean; ending_type?: string | null }) =>
    api<{ node: GraphNode; revision: number }>(`/stories/${sid}/nodes`, { method: "POST", json: body }),
  patchNode: (nid: string, body: Record<string, unknown> & { revision: number }) =>
    api<{ node: GraphNode; revision: number }>(`/nodes/${nid}`, { method: "PATCH", json: body }),
  deleteNode: (nid: string, revision: number) => api<{ revision: number }>(`/nodes/${nid}${q({ revision })}`, { method: "DELETE" }),
  addEdge: (sid: string, body: { revision: number; from_node: string; to_node: string; label: string }) =>
    api<{ edge: GraphEdge; revision: number }>(`/stories/${sid}/edges`, { method: "POST", json: body }),
  patchEdge: (eid: string, body: { revision: number; label?: string; to_node?: string; sort_order?: number }) =>
    api<{ edge: GraphEdge; revision: number }>(`/edges/${eid}`, { method: "PATCH", json: body }),
  deleteEdge: (eid: string, revision: number) => api<{ revision: number }>(`/edges/${eid}${q({ revision })}`, { method: "DELETE" }),
  positions: (sid: string, positions: { node_id: string; x: number; y: number }[]) =>
    api<void>(`/stories/${sid}/positions`, { method: "PUT", json: { positions } }),
  validate: (sid: string, mode: "full" | "confirm" | "publish" = "full") =>
    api<ValidationReport>(`/stories/${sid}/graph/validate`, { method: "POST", json: { mode } }),
  fill: (nid: string, instruction?: string) => api<JobOut>(`/nodes/${nid}/fill`, { method: "POST", json: { instruction } }),
  regenerate: (sid: string) => api<JobOut>(`/stories/${sid}/storyline/regenerate`, { method: "POST" }),
  confirm: (sid: string, revision: number) => api<{ story: StoryDetail; job: JobOut | null }>(`/stories/${sid}/storyline/confirm`, { method: "POST", json: { revision } }),
};

export const render = {
  all: (sid: string) => api<JobOut | { job: null }>(`/stories/${sid}/render`, { method: "POST" }),
  node: (nid: string) => api<JobOut>(`/nodes/${nid}/render`, { method: "POST" }),
};

export const jobs = {
  get: (id: string) => api<JobOut>(`/jobs/${id}`),
  active: (sid: string) => api<JobOut[]>(`/stories/${sid}/jobs/active`),
  cancel: (id: string) => api<JobOut>(`/jobs/${id}/cancel`, { method: "POST" }),
  /** 全站任务中心：我进行中的任务和刚结束的任务 */
  mine: () => api<MyJob[]>("/me/jobs"),
};

/** 运行模式：real = 真实模型；否则是离线示例模式（固定样例内容） */
export const meta = {
  get: () => api<{ llm: string; image: string; real: boolean }>("/meta"),
};

export const publish = {
  check: (sid: string, revision: number) => api<PublishCheck>(`/stories/${sid}/publish/check`, { method: "POST", json: { revision } }),
  publish: (sid: string, body: { revision: number; cover_node_id: string; title: string; logline: string; visibility: "public" | "unlisted"; positions: { node_id: string; x: number; y: number }[] }) =>
    api<VersionOut>(`/stories/${sid}/publish`, { method: "POST", json: body }),
  versions: (sid: string) => api<VersionOut[]>(`/stories/${sid}/versions`),
};

export const community = {
  list: (sort: "new" | "hot", cursor = 0, limit = 20) =>
    api<{ items: CommunityCard[]; next_cursor: number | null }>(`/community/stories${q({ sort, cursor, limit })}`),
  get: (id: string) => api<CommunityCard>(`/community/stories/${id}`),
};

export const play = {
  get: (sid: string) => api<Playable>(`/play/${sid}`),
  /** rewind：结局页"回到上一个分岔点"，从原来那一局的分岔节点开一局回退局 */
  start: (story_id: string, version_id: string, source: string, rewind?: { parent_session_id: string; branch_node_id: string }) =>
    api<{ session_id: string }>("/play/sessions", { method: "POST", json: { story_id, version_id, source, ...rewind } }),
  /** 各结局占已完成正式局的比例（公开的汇总数字） */
  endingShares: (sid: string) => api<{ completed: number; endings: Record<string, number | null> }>(`/play/${sid}/endings`),
  /** 当前玩家在这个故事里的记录：已解锁的结局、走过的场景和选择、最近的局 */
  progress: (sid: string) => api<PlayProgress>(`/play/${sid}/progress`),
  events: (sid: string, events: unknown[], keepalive = false) =>
    api<{ accepted: number; duplicates: number }>(`/play/sessions/${sid}/events`, {
      method: "POST", json: { events }, keepalive }),
  beaconEvents: (sid: string, events: unknown[]) => beacon(`/play/sessions/${sid}/events`, { events }),
  end: (sid: string) => api<void>(`/play/sessions/${sid}/end`, { method: "POST", json: { reason: "restart" } }),
};

type F = { version?: string | null; range?: Range };
export const analytics = {
  overview: () => api<Overview>("/analytics/overview"),
  summary: (sid: string, f: F) => api<Summary>(`/analytics/stories/${sid}/summary${q(f)}`),
  trend: (sid: string, f: F) => api<{ days: { date: string; plays: number; completion_rate: number | null }[] }>(`/analytics/stories/${sid}/trend${q(f)}`),
  edges: (sid: string, f: F & { sort?: string; from_node?: string }) => api<EdgeRow[]>(`/analytics/stories/${sid}/edges${q(f)}`),
  edgeTrend: (sid: string, eid: string, f: F) => api<{ days: { date: string; choices: number }[] }>(`/analytics/stories/${sid}/edges/${eid}/trend${q(f)}`),
  nodes: (sid: string, f: F) => api<NodeRow[]>(`/analytics/stories/${sid}/nodes${q(f)}`),
  map: (sid: string, f: F) => api<MapData>(`/analytics/stories/${sid}/map${q(f)}`),
};

/** 私有知识库（ToB）：挂在作者账号下，制作故事时作者自己选引入哪些 */
export const kb = {
  list: () => api<KnowledgeBase[]>("/kb"),
  create: (name: string, domain: string) => api<KnowledgeBase>("/kb", { method: "POST", json: { name, domain } }),
  get: (id: string) => api<KnowledgeBase>(`/kb/${id}`),
  patch: (id: string, body: { name?: string; domain?: string }) => api<KnowledgeBase>(`/kb/${id}`, { method: "PATCH", json: body }),
  remove: (id: string, force = false) => api<void>(`/kb/${id}${q({ force: force ? "true" : undefined })}`, { method: "DELETE" }),
  upload: (id: string, filename: string, data: string) =>
    api<{ document: KbDocument; duplicate: boolean; kb: KnowledgeBase }>(`/kb/${id}/documents`, { method: "POST", json: { filename, data } }),
  removeDocument: (did: string) => api<{ kb: KnowledgeBase }>(`/kb/documents/${did}`, { method: "DELETE" }),
  reindex: (id: string) => api<KnowledgeBase>(`/kb/${id}/reindex`, { method: "POST" }),
  outline: (id: string) => api<KbOutline>(`/kb/${id}/outline`),
  patchCategory: (cid: string, body: { name?: string; description?: string; sort?: number }) =>
    api<{ id: string; name: string }>(`/kb/categories/${cid}`, { method: "PATCH", json: body }),
  patchPoint: (pid: string, body: { title?: string; summary?: string; kind?: string; must_rule?: string; category_id?: string; merge_into?: string }) =>
    api<{ id: string }>(`/kb/points/${pid}`, { method: "PATCH", json: body }),
  chunk: (cid: string) => api<KbChunk>(`/kb/chunks/${cid}`),
  story: (sid: string) => api<{ items: StoryKnowledgeItem[] }>(`/stories/${sid}/knowledge`),
  /** 试玩草稿：和发布快照同样的知识库部分 */
  preview: (sid: string) => api<KnowledgePreview>(`/stories/${sid}/knowledge/preview`),
  putStory: (sid: string, items: StoryKnowledgeItem[]) =>
    api<{ items: StoryKnowledgeItem[] }>(`/stories/${sid}/knowledge`, { method: "PUT", json: { items: items.map(({ kb_id, point_ids }) => ({ kb_id, point_ids })) } }),
  assessment: (eid: string, body: { verdict: Verdict; rationale?: string; lock?: boolean }) =>
    api<{ edge: GraphEdge; revision: number }>(`/edges/${eid}/assessment`, { method: "PATCH", json: body }),
  interaction: (nid: string, interaction: Interaction | null, lock = true) =>
    api<{ node: GraphNode; revision: number }>(`/nodes/${nid}/interaction`, { method: "PATCH", json: { interaction, lock } }),
  report: (sid: string, f: F) => api<TrainingReportOut>(`/analytics/stories/${sid}/report${q(f)}`),
  regenerateReport: (sid: string, f: F) => api<{ job: JobOut }>(`/analytics/stories/${sid}/report/regenerate${q(f)}`, { method: "POST" }),
};
