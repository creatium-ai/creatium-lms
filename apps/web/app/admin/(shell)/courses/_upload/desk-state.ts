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
  | { kind: 'done'; course: CompletedUpload };

export interface DeskState {
  stage: Stage;
  /** Every upload of this course that is not finished, the one being sent included. */
  open: readonly VideoUpload[];
  problem: string | null;
  /** For a screen reader: what just happened, when nothing else on the page says it. */
  said: string;
}

/** How far an upload is before anything more of it is sent. */
export const progressOf = (upload: VideoUpload): Progress => ({
  phase: 'sending',
  sentBytes: Math.min(upload.receivedParts.length * upload.partSize, upload.byteSize),
  totalBytes: upload.byteSize,
  waiting: null,
});
