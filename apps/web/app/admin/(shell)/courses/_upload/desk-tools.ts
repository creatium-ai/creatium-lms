import type { CreateVideoUploadBody, VideoUpload } from '@open-lms/contracts';
import type { Answer, UploadApi } from './api';
import type { RunOptions } from './run';

/** What a desk works with: the API, other tabs, the clock, and the place its files are for. */
export interface DeskTools extends UploadApi {
  /**
   * Starts an upload, or finds the one that is open for this file already. Null: it was called off,
   * and the person was told why elsewhere.
   */
  start: (body: CreateVideoUploadBody, file: File) => Promise<Answer<VideoUpload> | null>;
  /**
   * `start` finds the open upload of a file itself. For a lesson: its place may be another one by
   * now, and what was changed around it is saved before anything is sent.
   */
  looksItself?: boolean;
  cancel: (uploadId: string) => Promise<Answer<unknown>>;
  /** Runs the work, or answers null when another tab is sending the same upload. */
  alone: <T>(uploadId: string, work: () => Promise<T>) => Promise<T | null>;
  wait: RunOptions['wait'];
  now: () => number;
  /** Words of its own for some codes, where the file is not for a whole course. */
  words?: Readonly<Record<string, string>>;
}
