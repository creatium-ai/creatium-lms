import type { VideoUpload } from '@open-lms/contracts';
import type { Course } from '../../../../_api/course-shape';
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
  | { kind: 'done'; course: Course };

export interface DeskState {
  stage: Stage;
  /** Every upload of this course that is not finished, the one being sent included. */
  open: readonly VideoUpload[];
  problem: string | null;
  /** For a screen reader: what just happened, when nothing else on the page says it. */
  said: string;
  /**
   * Whether the course is published, as the person read it when the file was chosen or was told
   * since. Undefined on a page that does not know.
   */
  live?: boolean;
}

/** The upload that the page is at, if it is at one. */
export const uploadAt = (stage: Stage): VideoUpload | null =>
  'upload' in stage ? stage.upload : null;

/** How far an upload is before anything more of it is sent. */
export const progressOf = (upload: VideoUpload): Progress => ({
  phase: 'sending',
  sentBytes: Math.min(upload.receivedParts.length * upload.partSize, upload.byteSize),
  totalBytes: upload.byteSize,
  waiting: null,
});
