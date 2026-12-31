import { type VideoRefusal } from '../audit-videos.js';
import { type AuditActor } from '../audit.js';
import { type Database } from '../sign-in.js';
import {
  attachVideo as attach,
  type AttachResult,
  type CourseSeenToAttach,
  type ProbedVideo,
} from './attach.js';
import { type VideoCompletionClaim } from './states.js';
import { endVideoUpload as end, reopenUpload as reopen } from './uploads.js';

export type { AttachRefusal, AttachResult, CourseSeenToAttach, ProbedVideo } from './attach.js';
export * from './attached.js';
export * from './captions-seen.js';
export * from './captions.js';
export * from './files.js';
export * from './parts.js';
export { targetOf, type UploadPlaceRefusal } from './place.js';
export * from './playback.js';
export * from './preview.js';
export * from './sweep.js';
export * from './begun.js';
export {
  claimCompletion,
  findVideoUpload,
  leasePart,
  listVideoUploads,
  startVideoUpload,
  type NewUpload,
  type StartRefusal,
  type StartResult,
  type UploadLimits,
  type VideoCompletionClaim,
  type VideoRow,
} from './uploads.js';

export const attachVideo: (
  db: Database,
  actor: AuditActor,
  claim: VideoCompletionClaim,
  probed: ProbedVideo,
  seen?: CourseSeenToAttach,
) => Promise<AttachResult> = attach;

export const reopenUpload: (db: Database, claim: VideoCompletionClaim) => Promise<void> = reopen;

export const endVideoUpload: (
  db: Database,
  actor: AuditActor,
  ...operation:
    | [id: string, why: { cancelled: true }]
    | [claim: VideoCompletionClaim, why: { refused: VideoRefusal }]
) => Promise<boolean> = end;
