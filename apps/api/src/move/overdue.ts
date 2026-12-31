import { companiesWithOverdueMove, endOverdueMove, type Database } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';

const EVERY_MS = 60_000;

/** Opens the companies whose new LMS took too long. One that fails does not hold up the others. */
export async function endOverdueMoves(db: Database, pauseHours: number, log: Log) {
  const counts = { succeeded: 0, failed: 0 };
  const failed = (err: unknown) => {
    counts.failed += 1;
    log({ level: 'error', msg: 'an overdue move was not ended', error: reasonOf(err) });
  };
  const companies = await companiesWithOverdueMove(db, pauseHours).catch((err: unknown) => {
    failed(err);
    return [];
  });
  for (const organisationId of companies) {
    try {
      if (await endOverdueMove(db, organisationId, pauseHours)) {
        counts.succeeded += 1;
        log({ level: 'warn', msg: 'overdue move ended', organisationId });
      }
    } catch (err) {
      failed(err);
    }
  }
  return counts;
}

/**
 * Looks now and then every minute. It runs also while MOVE_OUT is off: a company that was paused
 * when somebody turned it off still has to open again. Safe on several API servers at once.
 */
export function startMoveLimit(db: Database, pauseHours: number, log: Log): () => void {
  return jobSchedule({
    db,
    name: 'overdue-moves',
    log,
    everyMs: EVERY_MS,
    work: () => endOverdueMoves(db, pauseHours, log),
  });
}
