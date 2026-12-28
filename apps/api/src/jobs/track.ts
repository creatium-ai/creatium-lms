import {
  finishJob,
  heartbeatJob,
  startJob,
  type Database,
  type JobName,
  type JobResult,
} from '@open-lms/db';
import type { Log } from '../http/request-context.js';

interface Counts {
  succeeded: number;
  failed: number;
}

interface TrackingStore {
  start: (retry: boolean) => Promise<string | null>;
  beat: (run: string) => Promise<void>;
  finish: (run: string, result: JobResult) => Promise<void>;
}

type Work = () => Promise<Counts | void>;
type Track = ReturnType<typeof tracker>;
const HEARTBEAT_MS = 30_000;

function outcome(counts: Counts | void): JobResult {
  const failures = counts?.failed ?? 0;
  if (failures === 0) {
    return { outcome: 'worked', failures };
  }
  return { outcome: counts?.succeeded ? 'partly' : 'failed', failures };
}

export function tracker(store: TrackingStore, log: Log) {
  const protect = async <T>(save: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await save();
    } catch {
      log({ level: 'warn', msg: 'background job tracking unavailable' });
      return undefined;
    }
  };
  return async (work: Work, retry = false): Promise<void> => {
    const run = await protect(() => store.start(retry));
    if (run === null || (!run && retry)) {
      return;
    }
    const heartbeat = run
      ? setInterval(() => void protect(() => store.beat(run)), HEARTBEAT_MS)
      : undefined;
    heartbeat?.unref();
    let result: JobResult = { outcome: 'failed', failures: 1 };
    try {
      result = outcome(await work());
    } finally {
      clearInterval(heartbeat);
      if (run) {
        await protect(() => store.finish(run, result));
      }
    }
  };
}

export const trackJob = (db: Database, name: JobName, log: Log) =>
  tracker(
    {
      start: (retry) => startJob(db, name, retry),
      beat: (run) => heartbeatJob(db, name, run),
      finish: (run, result) => finishJob(db, name, run, result),
    },
    log,
  );

/** Poll a quiet queue without writing a status row every few seconds. */
function coalesced(track: Track, work: Work, every: number): Track {
  let last = 0;
  let previous: JobResult['outcome'] | undefined;
  return async (_work, retry) => {
    const run = async () => {
      try {
        const counts = await work();
        previous = outcome(counts).outcome;
        return counts;
      } catch (error) {
        previous = 'failed';
        throw error;
      }
    };
    if (retry || Date.now() - last >= every) {
      last = Date.now();
      await track(run, retry);
      return;
    }
    const before = previous;
    try {
      const counts = await run();
      if (before !== previous) {
        last = Date.now();
        await track(async () => counts);
      }
    } catch (error) {
      if (before !== previous) {
        last = Date.now();
        await track(async () => {
          throw error;
        });
      }
      throw error;
    }
  };
}

interface JobSchedule {
  db: Database;
  name: JobName;
  log: Log;
  work: Work;
  everyMs: number;
  immediate?: boolean;
  observeEveryMs?: number;
}

/** The same local slot serves a scheduled round and an operator retry. */
export function jobSchedule(plan: JobSchedule) {
  const { db, name, log, work, everyMs, immediate = true, observeEveryMs } = plan;
  const tracking = trackJob(db, name, log);
  const track = observeEveryMs ? coalesced(tracking, work, observeEveryMs) : tracking;
  let running: Promise<void> | undefined;
  const tick = (retry: boolean) => {
    running ??= track(work, retry)
      .catch(() => {
        log({ level: 'error', msg: 'background job did not finish', job: name });
      })
      .finally(() => {
        running = undefined;
      });
  };
  if (immediate) {
    tick(false);
  }
  const timer = setInterval(() => tick(false), everyMs);
  const retry = everyMs > 60_000 ? setInterval(() => tick(true), 60_000) : undefined;
  timer.unref();
  retry?.unref();
  return () => {
    clearInterval(timer);
    clearInterval(retry);
    return running;
  };
}
