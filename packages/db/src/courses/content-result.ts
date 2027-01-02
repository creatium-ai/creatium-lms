import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import {
  type AttemptState,
  changeAttempt,
  type ChangedBy,
  RETURNING_ATTEMPT,
} from './attempt-state.js';

/** How far a package says its learner is. */
export interface ContentResult {
  completed: boolean;
  /** Share done, when the content says. */
  progress: number | null;
  totalTimeSeconds: number;
}

/**
 * Only up: progress, time and completion never go back, whatever the content reports later. Its
 * clock is its own, so no more time counts than has passed since the attempt began.
 */
export function saveContentResult(
  tx: Transaction,
  attemptId: string,
  result: ContentResult,
  by: ChangedBy = 'learner',
): Promise<AttemptState | undefined> {
  const share = result.completed ? 1 : (result.progress ?? 0);
  const lastActivity =
    by === 'learner'
      ? sql`greatest(attempts.last_activity_at, now())`
      : sql`attempts.last_activity_at`;
  return changeAttempt(
    tx,
    sql`update attempts set
          progress = greatest(attempts.progress, ${share}::float8),
          time_spent_seconds = greatest(attempts.time_spent_seconds, least(
            ${result.totalTimeSeconds}::float8,
            extract(epoch from now() - attempts.started_at)::float8)),
          last_activity_at = ${lastActivity},
          completed_at = coalesce(attempts.completed_at,
            case when ${result.completed}::boolean then now() end)
        where attempts.id = ${attemptId}
        ${RETURNING_ATTEMPT}`,
    by,
  );
}

/** Credits time closed by the launch without changing its progress, completion or events. */
export async function creditLaunchTime(
  tx: Transaction,
  attempt: AttemptState,
  totalTimeSeconds: number | void,
): Promise<AttemptState> {
  if (totalTimeSeconds === undefined || totalTimeSeconds <= attempt.timeSpentSeconds) {
    return attempt;
  }
  const saved = await saveContentResult(tx, attempt.id, {
    completed: false,
    progress: null,
    totalTimeSeconds,
  });
  return saved ? { ...attempt, timeSpentSeconds: saved.timeSpentSeconds } : attempt;
}
