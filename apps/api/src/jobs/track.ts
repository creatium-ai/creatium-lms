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
const HEARTBEAT_MS = 30_000;

/** A slow tracking write must not build a queue of heartbeats for this run. */
function startHeartbeat(write: () => Promise<void>) {
  let pending = false;
  return setInterval(() => {
    if (pending) {
      return;
    }
    pending = true;
    void write().finally(() => {
      pending = false;
    });
  }, HEARTBEAT_MS);
}

function outcome(counts: Counts | void): JobResult {
  const failures = counts?.failed ?? 0;
  if (failures === 0) {
    return { outcome: 'worked', failures };
  }
  return { outcome: counts?.succeeded ? 'partly' : 'failed', failures };
}

export function tracker(store: TrackingStore, log: Log, alreadyClaimed = false) {
  const protect = async <T>(save: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await save();
    } catch {
      log({ level: 'warn', msg: 'background job tracking unavailable' });
      return undefined;
    }
  };
  return async (work: Work, retry = false): Promise<boolean> => {
    const run = await protect(() => store.start(retry));
    if ((run === null && !alreadyClaimed) || (!run && retry)) {
      return false;
    }
    const heartbeat = run ? startHeartbeat(() => protect(() => store.beat(run))) : undefined;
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
    return true;
  };
}

export const trackJob = (db: Database, name: JobName, log: Log, alreadyClaimed = false) =>
  tracker(
    {
      start: (retry) => startJob(db, name, retry),
      beat: (run) => heartbeatJob(db, name, run),
      finish: (run, result) => finishJob(db, name, run, result),
    },
    log,
    alreadyClaimed,
  );

interface JobSchedule {
  db: Database;
  name: JobName;
  log: Log;
  work: Work;
  everyMs: number;
  immediate?: boolean;
}

export function jobSchedule(plan: JobSchedule) {
  const { db, name, log, work, everyMs } = plan;
  const track = trackJob(db, name, log);
  return pollJob({
    ...plan,
    work: (retry) => track(work, retry),
    retryEveryMs: everyMs > 60_000 ? 60_000 : undefined,
  });
}

interface JobPoll extends Pick<JobSchedule, 'name' | 'log' | 'everyMs' | 'immediate'> {
  work: (retry: boolean) => Promise<boolean | void>;
  retryEveryMs?: number;
}

/** The same local slot serves a scheduled round and an operator retry. */
export function pollJob({ name, log, work, everyMs, immediate = true, retryEveryMs }: JobPoll) {
  let running: Promise<void> | undefined;
  let checkingRetry = false;
  let scheduled = false;
  const tick = (retry: boolean) => {
    if (running) {
      scheduled ||= checkingRetry && !retry;
      return;
    }
    checkingRetry = retry;
    running = work(retry)
      .then(async (ran) => {
        if (retry && ran === false && scheduled) {
          checkingRetry = false;
          await work(false);
        }
      })
      .catch(() => {
        log({ level: 'error', msg: 'background job did not finish', job: name });
      })
      .finally(() => {
        running = undefined;
        scheduled = false;
        checkingRetry = false;
      });
  };
  if (immediate) {
    tick(false);
  }
  const timer = setInterval(() => tick(false), everyMs);
  const retry = retryEveryMs ? setInterval(() => tick(true), retryEveryMs) : undefined;
  timer.unref();
  retry?.unref();
  return () => {
    clearInterval(timer);
    clearInterval(retry);
    scheduled = false;
    return running;
  };
}
