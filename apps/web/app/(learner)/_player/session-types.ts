import type { AttemptProgress, Playback } from '@open-lms/contracts';
import type { ClientResult } from '../_client/learner-api';
import type { LessonCalls } from '../_course/calls';
import type { PlayerReading, ReportFigures } from './report-figures';

export interface Stopped {
  /** `unauthenticated` can be resumed; anything else ends the player. */
  code: string;
  requestId: string | null;
  /** Earlier reports had failed, so more than the last moments may be missing. */
  unsaved?: true;
}

export interface ReporterView {
  /** The server's latest word on the attempt. */
  server: AttemptProgress;
  /** A report failed and will be sent again: "Not saved yet. Trying again." */
  retrying: boolean;
  /** A report is on its way or still to come, so `server` is not its last word on what played. */
  waiting: boolean;
  stopped: Stopped | null;
}

export interface ReporterWorld {
  send(report: ReportFigures): Promise<ClientResult<AttemptProgress>>;
  /** Runs `run` after `ms`; the answer cancels it. */
  later(run: () => void, ms: number): () => void;
  /** 0 to 1, to spread retries out. */
  jitter(): number;
  reading(): PlayerReading;
  adopt(serverTotal: number): void;
  show(view: ReporterView): void;
}

export interface SessionFlags {
  /** The video reached its end. */
  ended: boolean;
  /** The speed is above normal, where only real time counts. */
  fast: boolean;
  /** Nothing has loaded after a while. */
  slow: boolean;
  /** `cannot_play`: it failed before anything loaded. `interrupted`: it failed part way. */
  broken: 'cannot_play' | 'interrupted' | null;
  /** An uploaded video may not be loaded any more, and why. */
  refused: Stopped | null;
  /** The latest playback grant after renewal, even when the file is unchanged. */
  replacedBy: Playback | null;
}

/** What the player of a video asks the server for. */
export type VideoCalls = Pick<LessonCalls, 'sendProgress' | 'renewPlayback' | 'mediaAddress'>;

export interface SessionHooks {
  calls: VideoCalls;
  show(view: ReporterView): void;
  flag(flags: Partial<SessionFlags>): void;
  /** The play time the server holds for this attempt now; null when it cannot be read. */
  serverTotal(): Promise<number | null>;
}

export interface VideoSession {
  /** Check whether the server already confirmed completion on return. */
  confirm(attempt: AttemptProgress): void;
  /** After signing in again: send the figures the server refused. Settles once it answers. */
  resume(): Promise<void>;
  /** Load the video again from where it broke. */
  reload(): void;
  /** Another tab is taking the course over: pause and save. */
  release(): Promise<void>;
  /** The page is going: save, then stop listening. Settles once the last report is answered. */
  dispose(save?: boolean): Promise<void>;
}
