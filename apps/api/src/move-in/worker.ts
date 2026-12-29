import { randomUUID } from 'node:crypto';
import {
  claimArrival,
  forgetArrival,
  keepArrival,
  letGoOfArrival,
  LostArrival,
  readArrival,
  titleOfMovedFile,
  type Arrival,
  type Database,
  type Worker,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { pollJob, trackJob } from '../jobs/track.js';
import { clearFiles } from './clear-files.js';
import { FileStopped } from './copy-files.js';
import { type MoveInDeps } from './deps.js';
import { moveIn, MoveStopped, type MoveInRun } from './move-in.js';
import { OldLmsTrouble } from './old-lms.js';

const LOOK_EVERY_MS = 5_000;
const REPORT_CLAIM_FAILURE_EVERY_MS = 60_000;
const JOB = 'company-import';
/** Well within the minute after which another server may take over. */
const KEEP_EVERY_MS = 15_000;

/** What the admin is told. `broken`: something here went wrong, and the log says what. */
const troubleOf = (err: unknown): string =>
  err instanceof MoveStopped || err instanceof OldLmsTrouble || err instanceof FileStopped
    ? err.trouble
    : 'broken';

/** The company that arrives is known here as soon as there is a file to copy. */
async function fileOf(db: Database, organisationId: string, err: unknown): Promise<string | null> {
  if (!(err instanceof FileStopped)) {
    return null;
  }
  const arrivingId = (await readArrival(db, organisationId))?.arrivingId;
  return arrivingId ? titleOfMovedFile(db, arrivingId, err.file) : null;
}

/** Calls `isLost` once another server has the copy or it was canceled. */
function keepSaying(
  { db, keepEveryMs = KEEP_EVERY_MS }: MoveInDeps,
  who: Worker,
  isLost: () => void,
) {
  // A large file can take longer than the minute. Without an answer from the database it goes on.
  return setInterval(() => {
    keepArrival(db, who).catch((err: unknown) => {
      if (err instanceof LostArrival) {
        isLost();
      }
    });
  }, keepEveryMs);
}

/** Once more after the company is gone: a file may have been on its way until then. */
async function clearOwnFiles({ store, log }: MoveInDeps, organisationId: string): Promise<void> {
  await clearFiles(store, organisationId).catch((err: unknown) => {
    const msg = 'the files of the empty company are still in storage';
    log({ level: 'warn', msg, organisationId, error: reasonOf(err) });
  });
}

async function bring(run: Omit<MoveInRun, 'read'>): Promise<void> {
  const { deps, arrival } = run;
  const { organisationId } = arrival;
  let { arrivingId } = arrival;
  const read = async () => {
    const now = await readArrival(deps.db, organisationId);
    arrivingId = now?.arrivingId ?? arrivingId;
    return now;
  };
  await moveIn({ ...run, read });
  deps.log({ level: 'info', msg: 'a company moved in', organisationId: arrivingId });
  await clearOwnFiles(deps, organisationId);
}

/**
 * Nobody writes these files any more: the server that did has let go. This one asks before each
 * delete whether the arrival is still its own. If it stood still for longer than its minute,
 * another server may have cleared up, and the same company may be arriving again.
 */
async function clearUp({ db, store }: MoveInDeps, { arrivingId }: Arrival, who: Worker) {
  if (arrivingId) {
    await clearFiles(store, arrivingId, () => keepArrival(db, who));
  }
  await forgetArrival(db, who);
}

async function moveClaimed(run: Omit<MoveInRun, 'read'>, who: Worker, stop: AbortSignal) {
  const { deps, arrival, signal } = run;
  const { db, log } = deps;
  try {
    await (who.clearing ? clearUp(deps, arrival, who) : bring(run));
    return { succeeded: 1, failed: 0 };
  } catch (err) {
    if (err instanceof LostArrival || signal.aborted || stop.aborted) {
      // Only now nothing is written any more, so what was canceled can be cleared up.
      await letGoOfArrival(db, who);
      return { succeeded: 0, failed: 1 };
    }
    const trouble = troubleOf(err);
    const msg = who.clearing ? 'files of a canceled move are still in storage' : 'a move stopped';
    log({ level: 'error', msg, trouble, error: reasonOf(err) });
    await letGoOfArrival(db, who, trouble, await fileOf(db, arrival.organisationId, err));
    return { succeeded: 0, failed: 1 };
  }
}

type Track = ReturnType<typeof trackJob>;

async function work(
  deps: MoveInDeps,
  arrival: Arrival,
  worker: string,
  stop: AbortSignal,
  track?: Track,
) {
  const { organisationId } = arrival;
  const who = { organisationId, worker, clearing: arrival.step === 'canceling' };
  const lost = new AbortController();
  const signal = AbortSignal.any([stop, lost.signal]);
  const keeping = keepSaying(deps, who, () => lost.abort());
  const move = () => moveClaimed({ deps, arrival, worker, signal }, who, stop);
  try {
    return await (track ? track(move) : move());
  } finally {
    clearInterval(keeping);
  }
}

interface ImportTracking {
  claimed: Track;
  claimFailed: () => Promise<void>;
}

/** Looks for a company that is on its way and brings it here, if no other server does. */
export async function lookForArrival(
  deps: MoveInDeps,
  stop: AbortSignal,
  tracking?: ImportTracking,
) {
  const worker = randomUUID();
  const arrival = await claimArrival(deps.db, worker).catch(async (error: unknown) => {
    await tracking?.claimFailed();
    throw error;
  });
  if (arrival) {
    return work(deps, arrival, worker, stop, tracking?.claimed);
  }
}

/** Looks now and then every few seconds. Stopping it lets another server go on at once. */
export function startMovingIn(deps: MoveInDeps): () => Promise<void> {
  const stop = new AbortController();
  const track = trackJob(deps.db, JOB, deps.log);
  const trackClaimed = trackJob(deps.db, JOB, deps.log, true);
  let lastClaimFailure = -Infinity;
  const tracking: ImportTracking = {
    claimed: (move) => {
      lastClaimFailure = -Infinity;
      return trackClaimed(move);
    },
    claimFailed: async () => {
      if (Date.now() - lastClaimFailure >= REPORT_CLAIM_FAILURE_EVERY_MS) {
        lastClaimFailure = Date.now();
        await track(async () => ({ succeeded: 0, failed: 1 }));
      }
    },
  };
  const look = async () => {
    try {
      await lookForArrival(deps, stop.signal, tracking);
    } catch (err) {
      deps.log({ level: 'error', msg: 'could not look for a move', error: reasonOf(err) });
    }
  };
  const stopLooking = pollJob({
    name: JOB,
    log: deps.log,
    work: look,
    everyMs: LOOK_EVERY_MS,
  });
  return async () => {
    stop.abort();
    await stopLooking();
  };
}
