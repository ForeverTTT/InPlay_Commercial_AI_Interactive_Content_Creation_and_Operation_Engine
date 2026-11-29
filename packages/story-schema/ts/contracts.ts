// 自动生成：pnpm --filter @inplay/story-schema gen（来源 inplay_engine.contracts），不要手改

/**
 * 2–3 个标题备选，每个不超过 15 个字
 */
export type TitleCandidates = string[];
/**
 * 当前采用的标题，默认等于第一个候选
 */
export type Title = string;
/**
 * 一句话简介，不超过 60 字
 */
export type Logline = string;
/**
 * 2–4 个字的类型，例如：留学、悬疑、职场、校园
 */
export type Genre = string;
/**
 * 英文副标题，2–5 个英文单词，像电影海报上的那一行，例如 A Story of Arrival
 */
export type TaglineEn = string;
export type Purpose = "entertain" | "educate" | "promote" | "other";
/**
 * 故事发生的时间
 */
export type Time = string;
/**
 * 故事发生的地点
 */
export type Place = string;
/**
 * 世界里的规则或背景事实
 */
export type WorldRules = string[];
/**
 * 基调，例如：紧张而温暖
 */
export type Tone = string;
export type Themes = string[];
export type MustInclude = string[];
export type MustAvoid = string[];
export type NodeCount = number[];
export type EndingCount = number[];
export type Depth = number[];
export type Minutes = number[];
/**
 * 画风描述，可以直接拼进生图提示词，例如：电影感写实插画，冷暖对比光线
 */
export type Description = string;
/**
 * 2–4 个主色调的十六进制色值，例如 #1E2A38
 */
export type Palette = string[];
/**
 * 不希望出现的画面元素
 */
export type Negative = string;
export type Language = string;
export type OpenQuestions = string[];
export type Allowed = boolean;
export type Reasons = string[];
export type Id = string | null;
/**
 * 临时 key，例如 c1、c2
 */
export type Key = string;
export type Name = string;
/**
 * 身份，例如：留学生、房东
 */
export type Role = string;
export type NarrativeFunction = "protagonist" | "ally" | "antagonist" | "mentor" | "foil" | "other";
/**
 * 2–4 个性格关键词
 */
export type Personality = string[];
export type Motivation = string;
export type Secret = string | null;
/**
 * 说话风格，写对白时会用到
 */
export type SpeechStyle = string;
/**
 * 生成时是对方角色的 key，写库后是角色 uuid
 */
export type Target = string;
/**
 * 关系，例如：室友、暗中竞争
 */
export type Relation1 = string;
export type Relationships = Relation[];
/**
 * 两三句话的简介
 */
export type Bio = string;
/**
 * 外貌描述：年龄、发型、服装、标志性特征，用于生成头像
 */
export type Appearance = string;
export type IsUserCreated = boolean;
export type AvatarUrl = string | null;
export type SortOrder = number;
export type Locked = boolean;
export type Characters = CharacterProfile[];
export type CentralConflict = string;
/**
 * 幕的 key，例如 act1
 */
export type Key1 = string;
export type Title1 = string;
export type Key2 = string;
export type Summary = string;
export type Beats = Beat[];
/**
 * 这一幕计划的节点数
 */
export type PlannedNodes = number;
/**
 * 3 幕
 */
export type Acts = Act[];
export type BeatKey = string;
export type Options = string[];
export type RejoinBeat = string | null;
export type BranchPlan = BranchPoint[];
export type Key3 = string;
export type EndingType = "good" | "neutral" | "bad";
export type Trigger = string;
/**
 * 3–5 个结局
 */
export type EndingsPlan = EndingPlan[];
export type Id1 = string;
export type Key4 = string;
export type Title2 = string;
export type Summary1 = string | null;
export type ActRef = string | null;
export type BeatRef = string | null;
export type Narration = string | null;
/**
 * 说话角色的 id；旁白为 null
 */
export type Speaker = string | null;
export type Text = string;
export type Lines = DialogueLine[];
export type CharacterIds = string[];
export type Mood = string | null;
export type ChoiceSetup = string | null;
/**
 * 场景：地点、时间、天气
 */
export type Setting1 = string;
/**
 * 画面里出现的角色 id
 */
export type CharactersPresent = string[];
/**
 * 构图，例如：中景，主角在画面左侧
 */
export type Composition = string;
/**
 * 光线
 */
export type Lighting = string;
/**
 * 氛围
 */
export type Mood1 = string;
export type IsStart = boolean;
export type IsEnding = boolean;
export type EndingType1 = ("good" | "neutral" | "bad") | null;
export type ContentStatus = "empty" | "writing" | "ready" | "failed";
export type ImageStatus = "none" | "dirty" | "rendering" | "ready" | "failed";
export type ImageUrl = string | null;
export type Source = "ai" | "user";
export type X = number;
export type Y = number;
export type PointIds = string[];
export type Citations = {
  [k: string]: unknown;
}[];
export type Interaction = {
  [k: string]: unknown;
} | null;
export type IsGameover = boolean;
export type EndingReason = string | null;
export type EndingCitation = {
  [k: string]: unknown;
} | null;
export type Id2 = string;
export type Key5 = string;
export type FromNode = string;
export type ToNode = string;
export type Label = string;
export type SortOrder1 = number;
export type Source1 = "ai" | "user";
export type Assessment = {
  [k: string]: unknown;
} | null;
export type QuoteRef = {
  [k: string]: unknown;
} | null;
export type Condition = ("pass" | "fail") | null;
export type StoryId = string;
export type Revision = number;
export type Nodes = GraphNode[];
export type Edges = GraphEdge[];
export type NodeId = string;
/**
 * 场景描述，100–250 字，第二人称或第三人称
 */
export type Narration1 = string;
/**
 * 3–8 句对白
 */
export type Lines1 = DialogueLine[];
export type Mood2 = string;
/**
 * 让出边的选项在剧情上顺理成章的铺垫
 */
export type ChoiceSetup1 = string;
export type Code =
  | "cycle"
  | "no_start"
  | "multi_start"
  | "out_degree_low"
  | "out_degree_high"
  | "ending_has_out_edges"
  | "too_few_endings"
  | "unreachable"
  | "dead_end"
  | "duplicate_edge"
  | "self_loop"
  | "unknown_speaker"
  | "unknown_character"
  | "empty_content"
  | "missing_image"
  | "image_dirty"
  | "moderation_blocked"
  | "violation_to_good"
  | "escalation_no_recovery"
  | "no_compliant_route"
  | "gameover_no_reason"
  | "point_uncovered"
  | "input_edges"
  | "gameover_count"
  | "node_count_range"
  | "ending_count_range"
  | "depth_range";
export type Severity = "error" | "warn";
export type Target1 = string | null;
export type Message = string;
export type Ok = boolean;
export type Issues = Issue[];
export type SchemaVersion = "1.0";
export type Title3 = string;
export type Logline1 = string;
export type Genre1 = string;
export type Tagline = string;
export type Tone1 = string;
export type ArtStyle1 = string;
export type Palette1 = string[];
export type Id3 = string;
export type Name1 = string;
export type Role1 = string;
export type Bio1 = string;
export type AvatarUrl1 = string | null;
export type Characters1 = PublishedCharacter[];
export type StartNode = string;
export type Id4 = string;
export type Title4 = string;
export type ActRef1 = string | null;
export type Narration2 = string;
export type Lines2 = DialogueLine[];
export type CharacterIds1 = string[];
export type ImageUrl1 = string | null;
export type IsEnding1 = boolean;
export type EndingType2 = ("good" | "neutral" | "bad") | null;
export type Points = string[];
export type Citations1 = {
  [k: string]: unknown;
}[];
export type Interaction1 = {
  [k: string]: unknown;
} | null;
export type IsGameover1 = boolean;
export type EndingReason1 = string | null;
export type EndingCitation1 = {
  [k: string]: unknown;
} | null;
export type Nodes1 = PublishedNode[];
export type Id5 = string;
export type From = string;
export type To = string;
export type Label1 = string;
export type SortOrder2 = number;
export type Assessment1 = {
  [k: string]: unknown;
} | null;
export type QuoteSource = {
  [k: string]: unknown;
} | null;
export type Condition1 = ("pass" | "fail") | null;
export type Edges1 = PublishedEdge[];
export type Knowledge = {
  [k: string]: unknown;
} | null;
export type JobId = string;
export type Revision1 = number | null;
export type Type = "brief_ready";
export type JobId1 = string;
export type Revision2 = number | null;
export type Type1 = "character_added";
export type JobId2 = string;
export type Revision3 = number | null;
export type Type2 = "character_updated";
export type JobId3 = string;
export type Revision4 = number | null;
export type Type3 = "avatar_ready";
export type Id6 = string;
export type Url = string;
export type JobId4 = string;
export type Revision5 = number | null;
export type Type4 = "node_added";
export type JobId5 = string;
export type Revision6 = number | null;
export type Type5 = "edge_added";
export type JobId6 = string;
export type Revision7 = number | null;
export type Type6 = "node_removed";
export type Id7 = string;
export type JobId7 = string;
export type Revision8 = number | null;
export type Type7 = "edge_removed";
export type Id8 = string;
export type JobId8 = string;
export type Revision9 = number | null;
export type Type8 = "node_content";
export type JobId9 = string;
export type Revision10 = number | null;
export type Type9 = "image_ready";
export type Id9 = string;
export type Url1 = string;
export type JobId10 = string;
export type Revision11 = number | null;
export type Type10 = "validation";
export type JobId11 = string;
export type Revision12 = number | null;
export type Type11 = "progress";
export type Step = string;
export type Label2 = string;
export type Done = number;
export type Total = number;
export type JobId12 = string;
export type Revision13 = number | null;
export type Type12 = "stage_changed";
export type Stage =
  "idea" | "characters" | "characters_locked" | "storyline" | "storyline_confirmed" | "rendered" | "published";
export type JobId13 = string;
export type Revision14 = number | null;
export type Type13 = "error";
export type Code1 = string;
export type Message1 = string;
export type Target2 = string | null;
export type JobId14 = string;
export type Revision15 = number | null;
export type Type14 = "done";
export type Status = "done" | "failed" | "cancelled";
export type JobId15 = string;
export type Revision16 = number | null;
export type Type15 = "treatment_ready";
export type Text1 = string;
/**
 * 角色数量范围
 */
export type Characters2 = number[];
/**
 * 预计游玩时长（分钟）
 */
export type Minutes1 = number[];
export type Purpose1 = "auto" | "entertain" | "educate" | "promote";
/**
 * 画风；空 = 由 AI 按题材决定
 */
export type ArtStyle2 = string;
/**
 * 幕数
 */
export type Acts1 = number;
/**
 * 场景总数（含结局）
 */
export type Scenes = number[];
/**
 * 结局数
 */
export type Endings = number[];
/**
 * 每个场景的选项数
 */
export type Choices = number[];
/**
 * 从起点到结局经过几个选择
 */
export type Depth1 = number[];
export type Dialogue = "short" | "medium" | "long";
/**
 * 完整的文字版故事，800–1500 字，分 4–6 段，用空行分段：开端（主角是谁、处境）→ 发展（冲突升级、关键人物登场）→ 关键抉择（玩家会在哪几个地方做选择、每个选择通向哪里）→ 几种结局（好结局、坏结局分别是怎么走到的）。用第三人称叙述，具体、有画面感，人物只用给定的角色。
 */
export type Text2 = string;

export interface InPlayContracts {
  StoryBrief?: StoryBrief;
  CharacterProfile?: CharacterProfile;
  CharacterBible?: CharacterBible;
  PlotOutline?: PlotOutline;
  GraphNode?: GraphNode;
  GraphEdge?: GraphEdge;
  StoryGraph?: StoryGraph;
  DialogueLine?: DialogueLine;
  SceneContent?: SceneContent;
  VisualBrief?: VisualBrief;
  Issue?: Issue;
  ValidationReport?: ValidationReport;
  PublishedGraph?: PublishedGraph;
  BriefReady?: BriefReady;
  CharacterAdded?: CharacterAdded;
  CharacterUpdated?: CharacterUpdated;
  AvatarReady?: AvatarReady;
  NodeAdded?: NodeAdded;
  EdgeAdded?: EdgeAdded;
  NodeRemoved?: NodeRemoved;
  EdgeRemoved?: EdgeRemoved;
  NodeContent?: NodeContent;
  ImageReady?: ImageReady;
  Validation?: Validation;
  Progress?: Progress;
  StageChanged?: StageChanged;
  JobError?: JobError;
  JobDone?: JobDone;
  TreatmentReady?: TreatmentReady;
  GenerationSettings?: GenerationSettings;
  StoryTreatment?: StoryTreatment;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "StoryBrief".
 */
export interface StoryBrief {
  title_candidates: TitleCandidates;
  title: Title;
  logline: Logline;
  genre: Genre;
  tagline_en?: TaglineEn;
  purpose: Purpose;
  setting: Setting;
  tone: Tone;
  themes?: Themes;
  must_include?: MustInclude;
  must_avoid?: MustAvoid;
  target_shape?: TargetShape;
  art_style: ArtStyle;
  language?: Language;
  open_questions?: OpenQuestions;
  safety?: SafetyFlags;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "Setting".
 */
export interface Setting {
  time: Time;
  place: Place;
  world_rules?: WorldRules;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "TargetShape".
 */
export interface TargetShape {
  node_count?: NodeCount;
  ending_count?: EndingCount;
  depth?: Depth;
  minutes?: Minutes;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "ArtStyle".
 */
export interface ArtStyle {
  description: Description;
  palette?: Palette;
  negative?: Negative;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "SafetyFlags".
 */
export interface SafetyFlags {
  allowed?: Allowed;
  reasons?: Reasons;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "CharacterProfile".
 */
export interface CharacterProfile {
  id?: Id;
  key: Key;
  name: Name;
  role: Role;
  narrative_function?: NarrativeFunction;
  personality?: Personality;
  motivation?: Motivation;
  secret?: Secret;
  speech_style?: SpeechStyle;
  relationships?: Relationships;
  bio?: Bio;
  appearance?: Appearance;
  is_user_created?: IsUserCreated;
  avatar_url?: AvatarUrl;
  sort_order?: SortOrder;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "Relation".
 */
export interface Relation {
  target: Target;
  relation: Relation1;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "CharacterBible".
 */
export interface CharacterBible {
  locked: Locked;
  characters: Characters;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "PlotOutline".
 */
export interface PlotOutline {
  central_conflict: CentralConflict;
  acts: Acts;
  branch_plan?: BranchPlan;
  endings_plan: EndingsPlan;
  must_include_coverage?: MustIncludeCoverage;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "Act".
 */
export interface Act {
  key: Key1;
  title: Title1;
  beats: Beats;
  planned_nodes?: PlannedNodes;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "Beat".
 */
export interface Beat {
  key: Key2;
  summary: Summary;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "BranchPoint".
 */
export interface BranchPoint {
  beat_key: BeatKey;
  options: Options;
  rejoin_beat?: RejoinBeat;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "EndingPlan".
 */
export interface EndingPlan {
  key: Key3;
  ending_type: EndingType;
  trigger: Trigger;
}
export interface MustIncludeCoverage {
  [k: string]: string;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "GraphNode".
 */
export interface GraphNode {
  id: Id1;
  key: Key4;
  title: Title2;
  summary?: Summary1;
  act_ref?: ActRef;
  beat_ref?: BeatRef;
  narration?: Narration;
  lines?: Lines;
  character_ids?: CharacterIds;
  mood?: Mood;
  choice_setup?: ChoiceSetup;
  visual_brief?: VisualBrief | null;
  is_start?: IsStart;
  is_ending?: IsEnding;
  ending_type?: EndingType1;
  content_status?: ContentStatus;
  image_status?: ImageStatus;
  image_url?: ImageUrl;
  source?: Source;
  pos?: Point | null;
  point_ids?: PointIds;
  citations?: Citations;
  interaction?: Interaction;
  is_gameover?: IsGameover;
  ending_reason?: EndingReason;
  ending_citation?: EndingCitation;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "DialogueLine".
 */
export interface DialogueLine {
  speaker?: Speaker;
  text: Text;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "VisualBrief".
 */
export interface VisualBrief {
  setting: Setting1;
  characters_present?: CharactersPresent;
  composition?: Composition;
  lighting?: Lighting;
  mood?: Mood1;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "Point".
 */
export interface Point {
  x: X;
  y: Y;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "GraphEdge".
 */
export interface GraphEdge {
  id: Id2;
  key: Key5;
  from_node: FromNode;
  to_node: ToNode;
  label: Label;
  sort_order?: SortOrder1;
  source?: Source1;
  assessment?: Assessment;
  quote_ref?: QuoteRef;
  condition?: Condition;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "StoryGraph".
 */
export interface StoryGraph {
  story_id: StoryId;
  revision?: Revision;
  nodes?: Nodes;
  edges?: Edges;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "SceneContent".
 */
export interface SceneContent {
  node_id: NodeId;
  narration: Narration1;
  lines: Lines1;
  mood: Mood2;
  choice_setup: ChoiceSetup1;
  visual_brief: VisualBrief;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "Issue".
 */
export interface Issue {
  code: Code;
  severity: Severity;
  target?: Target1;
  message: Message;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "ValidationReport".
 */
export interface ValidationReport {
  ok: Ok;
  issues?: Issues;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "PublishedGraph".
 */
export interface PublishedGraph {
  schema_version?: SchemaVersion;
  story: PublishedStory;
  characters: Characters1;
  start_node: StartNode;
  nodes: Nodes1;
  edges: Edges1;
  knowledge?: Knowledge;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "PublishedStory".
 */
export interface PublishedStory {
  title: Title3;
  logline?: Logline1;
  genre?: Genre1;
  tagline?: Tagline;
  tone?: Tone1;
  art_style?: ArtStyle1;
  palette?: Palette1;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "PublishedCharacter".
 */
export interface PublishedCharacter {
  id: Id3;
  name: Name1;
  role: Role1;
  bio?: Bio1;
  avatar_url?: AvatarUrl1;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "PublishedNode".
 */
export interface PublishedNode {
  id: Id4;
  title: Title4;
  act_ref?: ActRef1;
  narration: Narration2;
  lines?: Lines2;
  character_ids?: CharacterIds1;
  image_url: ImageUrl1;
  is_ending?: IsEnding1;
  ending_type?: EndingType2;
  pos: Point;
  points?: Points;
  citations?: Citations1;
  interaction?: Interaction1;
  is_gameover?: IsGameover1;
  ending_reason?: EndingReason1;
  ending_citation?: EndingCitation1;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "PublishedEdge".
 */
export interface PublishedEdge {
  id: Id5;
  from: From;
  to: To;
  label: Label1;
  sort_order?: SortOrder2;
  assessment?: Assessment1;
  quote_source?: QuoteSource;
  condition?: Condition1;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "BriefReady".
 */
export interface BriefReady {
  job_id: JobId;
  revision?: Revision1;
  type?: Type;
  brief: StoryBrief;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "CharacterAdded".
 */
export interface CharacterAdded {
  job_id: JobId1;
  revision?: Revision2;
  type?: Type1;
  character: CharacterProfile;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "CharacterUpdated".
 */
export interface CharacterUpdated {
  job_id: JobId2;
  revision?: Revision3;
  type?: Type2;
  character: CharacterProfile;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "AvatarReady".
 */
export interface AvatarReady {
  job_id: JobId3;
  revision?: Revision4;
  type?: Type3;
  id: Id6;
  url: Url;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "NodeAdded".
 */
export interface NodeAdded {
  job_id: JobId4;
  revision?: Revision5;
  type?: Type4;
  node: GraphNode;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "EdgeAdded".
 */
export interface EdgeAdded {
  job_id: JobId5;
  revision?: Revision6;
  type?: Type5;
  edge: GraphEdge;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "NodeRemoved".
 */
export interface NodeRemoved {
  job_id: JobId6;
  revision?: Revision7;
  type?: Type6;
  id: Id7;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "EdgeRemoved".
 */
export interface EdgeRemoved {
  job_id: JobId7;
  revision?: Revision8;
  type?: Type7;
  id: Id8;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "NodeContent".
 */
export interface NodeContent {
  job_id: JobId8;
  revision?: Revision9;
  type?: Type8;
  node: GraphNode;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "ImageReady".
 */
export interface ImageReady {
  job_id: JobId9;
  revision?: Revision10;
  type?: Type9;
  id: Id9;
  url: Url1;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "Validation".
 */
export interface Validation {
  job_id: JobId10;
  revision?: Revision11;
  type?: Type10;
  report: ValidationReport;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "Progress".
 */
export interface Progress {
  job_id: JobId11;
  revision?: Revision12;
  type?: Type11;
  step: Step;
  label?: Label2;
  done?: Done;
  total?: Total;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "StageChanged".
 */
export interface StageChanged {
  job_id: JobId12;
  revision?: Revision13;
  type?: Type12;
  stage: Stage;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "JobError".
 */
export interface JobError {
  job_id: JobId13;
  revision?: Revision14;
  type?: Type13;
  code: Code1;
  message: Message1;
  target?: Target2;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "JobDone".
 */
export interface JobDone {
  job_id: JobId14;
  revision?: Revision15;
  type?: Type14;
  status: Status;
}
/**
 * 文字版故事写好了（和头像同时进行，不用等整个任务结束就能先看到）。
 *
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "TreatmentReady".
 */
export interface TreatmentReady {
  job_id: JobId15;
  revision?: Revision16;
  type?: Type15;
  text: Text1;
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "GenerationSettings".
 */
export interface GenerationSettings {
  characters?: Characters2;
  minutes?: Minutes1;
  purpose?: Purpose1;
  art_style?: ArtStyle2;
  acts?: Acts1;
  scenes?: Scenes;
  endings?: Endings;
  choices?: Choices;
  depth?: Depth1;
  dialogue?: Dialogue;
  /** 每一步用哪家接口：openai（GPT）/ openrouter / qwen。没填的步骤用服务器默认 */
  providers?: { characters?: string; storyline?: string; visual?: string; treatment?: string };
}
/**
 * This interface was referenced by `InPlayContracts`'s JSON-Schema
 * via the `definition` "StoryTreatment".
 */
export interface StoryTreatment {
  text: Text2;
}
