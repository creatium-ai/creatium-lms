import { type attempts } from '../schema.js';
import { type AttemptState } from './attempt-state.js';

/** How far an attempt read as a record is. */
export function attemptStateOf(attempt: typeof attempts.$inferSelect | null): AttemptState | null {
  if (!attempt) {
    return null;
  }
  const position = Number(attempt.state.positionSeconds ?? 0);
  return {
    id: attempt.id,
    progress: attempt.progress,
    timeSpentSeconds: attempt.timeSpentSeconds,
    positionSeconds: Number.isFinite(position) ? position : 0,
    startedAt: attempt.startedAt,
    lastActivityAt: attempt.lastActivityAt,
    completedAt: attempt.completedAt,
  };
}
