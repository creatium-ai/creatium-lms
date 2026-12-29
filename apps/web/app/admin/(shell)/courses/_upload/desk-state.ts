import type { VideoUpload } from '@open-lms/contracts';
import type { CompletedUpload } from '../../../../_api/course-shape';
import type { Progress } from './run';

export type Stage =
  | { kind: 'choosing' }
  | { kind: 'starting'; fileName: string }
  | {
      kind: 'sending' | 'paused';
      upload: VideoUpload;
      progress: Progress;
      secondsLeft: number | null;
    }
  /** All is sent, but the course was published meanwhile: the person has to say so once more. */
  | { kind: 'asking'; upload: VideoUpload }
  | { kind: 'done'; course: CompletedUpload };

export interface DeskState {
  stage: Stage;
  /** Every upload of this course that is not finished, the one being sent included. */
  open: readonly VideoUpload[];
  problem: string | null;
  /** With a problem: the same file can be tried again without choosing it once more. */
  canRetry: boolean;
  /** For a screen reader: what just happened, when nothing else on the page says it. */
  said: string;
  /** Publication learned from an upload since the page last received a draft. */
  live?: boolean;
}

/** How a page starts, with the uploads that were found open. */
export const deskWith = (open: readonly VideoUpload[]): DeskState => ({
  stage: { kind: 'choosing' },
  open,
  problem: null,
  canRetry: false,
  said: '',
});

/** The upload that the page is at, if it is at one. */
export const uploadAt = (stage: Stage): VideoUpload | null =>
  'upload' in stage ? stage.upload : null;

/** Whether this upload is the one that the page is at. */
export const isAt = (stage: Stage, uploadId: string): boolean =>
  uploadAt(stage)?.uploadId === uploadId;

/** Whether an upload can still be thrown away: not once it is in the course, or being checked. */
export const canCancel = ({ stage, open }: DeskState, uploadId: string | null): boolean =>
  open.some((upload) => upload.uploadId === uploadId) &&
  !(stage.kind === 'sending' && stage.progress.phase === 'checking' && isAt(stage, uploadId ?? ''));

/** How far an upload is before anything more of it is sent. */
export const progressOf = (upload: VideoUpload): Progress => ({
  phase: 'sending',
  sentBytes: Math.min(upload.receivedParts.length * upload.partSize, upload.byteSize),
  totalBytes: upload.byteSize,
  waiting: null,
});
