import { companiesWithOverdueMove, endOverdueMove, type Database } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';

const EVERY_MS = 60_000;

/** Opens the companies whose new LMS took too long. One that fails does not hold up the others. */
export async function endOverdueMoves(db: Database, pauseHours: number, log: Log): Promise<void> {
  const failed = (err: unknown) =>
    log({ level: 'error', msg: 'an overdue move was not ended', error: reasonOf(err) });
  const companies = await companiesWithOverdueMove(db, pauseHours).catch((err: unknown) => {
    failed(err);
    return [];
  });
  for (const organisationId of companies) {
    try {
      if (await endOverdueMove(db, organisationId, pauseHours)) {
        log({ level: 'warn', msg: 'overdue move ended', organisationId });
      }
    } catch (err) {
      failed(err);
    }
  }
}

/**
 * Looks now and then every minute. It runs also while MOVE_OUT is off: a company that was paused
 * when somebody turned it off still has to open again. Safe on several API servers at once.
 */
export function startMoveLimit(db: Database, pauseHours: number, log: Log): () => void {
  let running = false;
  const look = async () => {
    if (running) {
      return;
    }
    running = true;
    await endOverdueMoves(db, pauseHours, log);
    running = false;
  };
  void look();
  const timer = setInterval(() => void look(), EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
