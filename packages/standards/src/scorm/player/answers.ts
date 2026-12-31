/** Why the content cannot save. `offline` and `too_large` can pass; the others are for good. */
export type StopReason =
  'superseded' | 'ended' | 'not_allowed' | 'refused' | 'offline' | 'too_large';

export type PlayerEvent =
  | { event: 'ready' }
  /** `unsaved`: only the earlier part is saved, and what was too much is held back. */
  /** `waiting`: a part is saved of what could not be sent before, and the rest is on its way. */
  /** `completed`: said once, with the first save after which the server counts the course as done. */
  | { event: 'saved' | 'finished'; unsaved?: true; waiting?: true; completed?: true }
  /** Work could not be sent and will be tried again; `saved` without `waiting` ends it. */
  | { event: 'waiting' }
  /** `unsaved`: work was refused, so the latest of it is not saved. */
  | { event: 'stopped'; reason: StopReason; unsaved?: true };

const REASONS: Readonly<Record<string, StopReason>> = {
  launch_superseded: 'superseded',
  conflict: 'ended',
  not_found: 'not_allowed',
  not_enrolled: 'not_allowed',
  deactivated: 'not_allowed',
  course_not_published: 'not_allowed',
};

export const reasonFor = (code: string | undefined): StopReason => REASONS[code ?? ''] ?? 'refused';

/** Whether the same request may get through later. */
export const canRetry = (status: number): boolean =>
  status >= 500 || status === 429 || status === 408;

const RETRY_AFTER = [1_000, 2_000, 5_000, 15_000, 30_000];
export const OFFLINE_AFTER = 3;

/** How long to wait after so many failures in a row. */
export const waitAfter = (failures: number): number =>
  RETRY_AFTER[Math.min(failures, RETRY_AFTER.length) - 1];
