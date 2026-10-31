// 自动生成：pnpm --filter @inplay/story-schema gen
export * from "./contracts";
export * from "./limits";
import type { BriefReady, TreatmentReady, CharacterAdded, CharacterUpdated, AvatarReady, NodeAdded, EdgeAdded, NodeRemoved, EdgeRemoved, NodeContent, ImageReady, Validation, Progress, StageChanged, JobError, JobDone } from "./contracts";

/** 流式事件（工程架构设计 5.8），用 type 区分 */
export type StreamEvent = BriefReady | TreatmentReady | CharacterAdded | CharacterUpdated | AvatarReady | NodeAdded | EdgeAdded | NodeRemoved | EdgeRemoved | NodeContent | ImageReady | Validation | Progress | StageChanged | JobError | JobDone;
