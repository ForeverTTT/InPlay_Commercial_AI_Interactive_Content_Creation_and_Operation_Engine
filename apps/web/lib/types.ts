// 前端用的类型：契约类型从 @inplay/story-schema 导入，接口响应的组合类型在这里定义（工程架构设计 8.3）
import type {
  GenerationSettings,
  CharacterProfile, GraphEdge, GraphNode, Issue, PublishedGraph, StoryBrief, ValidationReport,
} from "@inplay/story-schema";

export type { CharacterProfile, GenerationSettings, GraphEdge, GraphNode, Issue, PublishedGraph, StoryBrief, ValidationReport };
export type Stage = "idea" | "characters" | "characters_locked" | "storyline" | "storyline_confirmed" | "rendered" | "published";
export type Visibility = "public" | "unlisted" | "delisted";
export type JobSystem = "intent_characters" | "storyline" | "visual" | "complete_character" | "avatar" | "fill_node" | "render_node" | "treatment" | "report";

export interface JobOut {
  id: string;
  story_id: string;
  system: JobSystem;
  target_id: string | null;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  progress: { step?: string; label?: string; done?: number; total?: number };
  error: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface StoryDetail {
  story: { id: string; idea: string; title: string | null; logline: string | null; created_at: string; updated_at: string };
  brief: StoryBrief | null;
  stage: Stage;
  revision: number;
  characters_locked: boolean;
  current_version: { id: string; version_no: number; published_at: string; draft_revision: number; cover_url: string | null } | null;
  visibility: Visibility;
  last_step: string | null;
  has_unpublished_changes: boolean;
  active_jobs: JobOut[];
  /** 生成参数（缺的项已补默认值） */
  settings: GenerationSettings;
  /** 文字版故事：角色生成后由 AI 写，作者可以修改 */
  treatment: { text: string; source: "ai" | "user"; updated_at: string | null } | null;
}

/** 全站任务中心里的一条任务 */
export interface MyJob extends JobOut {
  story_title: string;
  started_at: string | null;
}

export interface DraftSnapshot extends StoryDetail {
  characters: CharacterProfile[];
  graph: { story_id: string; revision: number; nodes: GraphNode[]; edges: GraphEdge[] };
  report: ValidationReport;
}

export interface CommunityCard {
  id: string;
  title: string;
  logline: string | null;
  cover_url: string | null;
  plays: number;
  completion_rate: number | null;
  minutes: number;
  endings: number;
  nodes: number;
  author: string;
  published_at: string;
  /** 类型（如"留学"）和英文副标题；旧作品可能是空字符串 */
  genre: string;
  tagline: string;
  tone: string;
  /** 第一幕的标题 */
  start_title: string | null;
  /** 前 4 位角色；cast_count 是总人数 */
  cast: { id: string; name: string; role: string; bio: string | null; avatar_url: string | null }[];
  cast_count: number;
  /** 封面以外的另一张场景剧照 */
  still_url: string | null;
}

export interface MyStory {
  id: string;
  title: string;
  stage: Stage;
  visibility: Visibility;
  cover_url: string | null;
  plays: number;
  completion_rate: number | null;
  has_unpublished_changes: boolean;
  published: boolean;
  updated_at: string;
  /** 样例作品：每个登录用户都能看到 */
  sample?: boolean;
  /** 当前用户是不是作者 */
  mine?: boolean;
}

export interface MyPlay {
  story: { id: string; title: string; cover_url: string | null };
  endings_reached: number;
  endings_total: number | null;
  last_played_at: string;
  total_ms: number;
}

export interface Playable {
  story_id: string;
  version_id: string;
  version_no: number;
  graph: PublishedGraph;
  is_author: boolean;
  minutes: number | null;
}

export interface PublishCheck {
  ok: boolean;
  issues: Issue[];
  moderation: { ok: boolean; reasons: string[] };
  revision: number;
}

export interface VersionOut {
  id: string;
  version_no: number;
  published_at: string;
  title?: string;
  is_current?: boolean;
  node_count?: number;
  ending_count?: number;
  cover_url?: string | null;
  share_url?: string;
}

export interface Summary {
  plays: number;
  playing: number;
  players: number;
  completion_rate: number | null;
  avg_duration_ms: number | null;
  avg_nodes: number | null;
  drop_rate: number | null;
  prev_plays: number | null;
  prev_completion_rate: number | null;
  endings: { node_id: string; title: string; ending_type: string | null; count: number; avg_duration_ms: number | null; avg_nodes: number | null }[];
  sources: { community: number; link: number; direct: number };
}

export interface EdgeRow {
  edge_id: string;
  from_node: string;
  to_node: string;
  from_title: string | null;
  to_title: string | null;
  label: string;
  choices: number;
  share_in_node: number | null;
  share_global: number | null;
  players: number;
  dwell_median_ms: number | null;
  completion_after: number | null;
  drops_after: number;
  top_ending: string | null;
  trend7d: number[];
}

export interface NodeRow {
  node_id: string;
  title: string;
  is_ending: boolean;
  ending_type: string | null;
  reaches: number;
  players: number;
  reach_rate: number | null;
  dwell_median_ms: number | null;
  drops: number;
  drop_rate: number | null;
  out_degree: number;
  ending_share?: number | null;
}

export interface MapData {
  version_id: string | null;
  graph: PublishedGraph | null;
  plays: number;
  completed?: number;
  nodes: Record<string, NodeRow>;
  edges: Record<string, EdgeRow>;
  top_paths: { path: string[]; ending_node: string | null; sessions: number; share: number }[];
}

export interface Overview {
  totals: { plays: number; players: number; completion_rate: number | null };
  works: {
    story_id: string; title: string; cover_url: string | null; visibility: Visibility; version_no: number;
    nodes: number; endings: number; plays: number; players: number; completion_rate: number | null;
    drop_rate: number | null; last_played_at: string | null;
    /** 近 30 天每天的局数，最后一项是今天 */
    trend30d: number[];
  }[];
}

export type Range = "today" | "7d" | "30d" | "all";

/** "我玩过的"：一个玩家在一个故事里的记录（只含当前版本里还在的节点和边） */
export interface PlayProgress {
  endings: string[];
  visited_nodes: string[];
  visited_edges: string[];
  sessions: { id: string; started_at: string; status: "playing" | "completed" | "abandoned" | "dropped";
    ending_node: string | null; nodes: number; duration_ms: number | null; rewind: boolean }[];
}

// —— 知识库（ToB）——
export type Verdict = "compliant" | "risky" | "violation" | "neutral";
export interface Citation { chunk_id: string; quote: string; span: number[] | null }
export interface Assessment { verdict: Verdict; point_id: string | null; rationale: string; chunk_id: string | null; violates_rule?: boolean; locked_by_author?: boolean }
export interface AnswerRule { match: "keywords" | "exact"; must_include: string[][]; must_not: string[]; exact: string | null }
export interface Interaction { kind: "input"; prompt: string; answer_rule: AnswerRule; locked_by_author?: boolean }

export interface KnowledgeBase {
  id: string; name: string; domain: string; status: "empty" | "indexing" | "ready" | "failed";
  progress: { step?: string; label?: string; done?: number; total?: number }; error: string | null;
  updated_at: string; documents: number; points: number; used_by: number;
  /** 样例知识库：每个登录用户都能查看和引用 */
  sample?: boolean;
  /** 当前用户是不是所有者 */
  mine?: boolean;
}
export interface KbSource { chunk_id: string; doc: string; path: string; lines: [number, number] }
export interface KbPoint { id: string; title: string; summary: string; kind: string; must_rule: string | null; edited_by_author: boolean; stale: boolean; sources: KbSource[] }
export interface KbCategory { id: string | null; name: string; description: string; points: KbPoint[] }
export interface KbDocument { id: string; title: string; lines: number; chars: number; status: string; error: string | null; sections: number; created_at: string }
export interface KbOutline { kb: KnowledgeBase; documents: KbDocument[]; categories: KbCategory[]; used_by: { story_id: string; title: string; stage: Stage }[] }
export interface KbChunk { doc: string; path: string; lines: [number, number]; text: string; section_text: string; section_start: number; char_start: number }
export interface StoryKnowledgeItem { kb_id: string; name?: string; domain?: string; point_ids: string[]; points?: { id: string; title: string; category: string | null }[] }

/** 发布快照里的知识库部分（短编号，不含内部 id） */
export interface SnapshotKnowledge {
  domain: string;
  /** no：知识点编号（如 04·02，和知识库页一致）；summary：白话说明。旧版本发布的故事没有这两项 */
  points: Record<string, { title: string; category: string; must_rule: string | null; summary?: string; no?: string }>;
  sources: Record<string, { kb: string; doc: string; path: string; lines: [number, number]; text: string }>;
}
export interface SnapshotCite { source: string; quote: string; span: number[] | null }
export interface SnapshotAssessment { verdict: Verdict; point: string | null; rationale: string; source: string | null }

export interface TrainingPoint {
  ref: string; title: string; category: string; must_rule: string | null; seen: number; choices: number;
  correct_rate: number | null; violation_rate: number | null; risky_rate: number | null; avg_think_s: number | null;
}
export interface TrainingStats {
  domain: string;
  sample: { plays: number; finished: number; completed: number; completion_rate: number | null; gameover_rate: number | null; avg_duration_s: number | null; enough: boolean };
  categories: { category: string; mastery: number | null; points: TrainingPoint[] }[];
  verdicts: Record<Verdict, number>;
  input: { attempts: number; pass_rate: number | null };
  retry_fix_rate: number | null; retries: number; recovery_rate: number | null; escalations: number;
  top_mistakes: { option: string; scene: string; rate: number; count: number; verdict: Verdict; rationale: string }[];
  gameover_reasons: { reason: string; share: number }[];
  input_misses: { point: string; missing: string; share: number }[];
  endings: { title: string; type: string | null; share: number }[];
}
export interface ReportTextOut {
  overview: string;
  weaknesses: { category: string; point: string; evidence: string; diagnosis: string; recommendation: string }[];
  strengths: string[]; actions: string[];
}
export interface TrainingReportOut { stats: TrainingStats | null; text: ReportTextOut | null; fingerprint: string | null; stale: boolean; generated_at: string | null }

/** 试玩草稿的知识库部分：结构和发布快照一样（knowledge + 每个节点、每条边的字段） */
export interface KnowledgePreview {
  knowledge: SnapshotKnowledge | null;
  nodes: Record<string, { points: string[]; citations: SnapshotCite[]; interaction: Interaction | null; is_gameover: boolean;
    ending_reason: string | null; ending_citation: SnapshotCite | null }>;
  edges: Record<string, { assessment: SnapshotAssessment | null; quote_source: SnapshotCite | null; condition: "pass" | "fail" | null }>;
}
