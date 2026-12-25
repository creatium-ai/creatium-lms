import { randomUUID } from 'node:crypto';
import {
  claimArrival,
  keepArrival,
  letGoOfArrival,
  LostArrival,
  readArrival,
  titleOfMovedFile,
  type Arrival,
  type Database,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { FileStopped } from './copy-files.js';
import { type MoveInDeps } from './deps.js';
import { moveIn, MoveStopped } from './move-in.js';
import { OldLmsTrouble } from './old-lms.js';

const LOOK_EVERY_MS = 5_000;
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

async function work(deps: MoveInDeps, arrival: Arrival, worker: string, stop: AbortSignal) {
  const { db, log, keepEveryMs = KEEP_EVERY_MS } = deps;
  const { organisationId } = arrival;
  const who = { organisationId, worker };
  const lost = new AbortController();
  const signal = AbortSignal.any([stop, lost.signal]);
  // A large file can take longer than the minute. Without an answer from the database it goes on.
  const keeping = setInterval(() => {
    keepArrival(db, who).catch((err: unknown) => {
      if (err instanceof LostArrival) {
        lost.abort();
      }
    });
  }, keepEveryMs);
  const read = () => readArrival(db, organisationId);
  try {
    await moveIn({ deps, arrival, worker, signal, read });
    log({ level: 'info', msg: 'a company moved in', organisationId: arrival.arrivingId });
  } catch (err) {
    if (err instanceof LostArrival || lost.signal.aborted) {
      return;
    }
    const trouble = stop.aborted ? null : troubleOf(err);
    if (trouble) {
      log({ level: 'error', msg: 'a move stopped', trouble, error: reasonOf(err) });
    }
    await letGoOfArrival(db, who, trouble, await fileOf(db, organisationId, err));
  } finally {
    clearInterval(keeping);
  }
}

/** Looks for a company that is on its way and brings it here, if no other server does. */
export async function lookForArrival(deps: MoveInDeps, stop: AbortSignal): Promise<void> {
  const worker = randomUUID();
  const arrival = await claimArrival(deps.db, worker);
  if (arrival) {
    await work(deps, arrival, worker, stop);
  }
}

/** Looks now and then every few seconds. Stopping it lets another server go on at once. */
export function startMovingIn(deps: MoveInDeps): () => Promise<void> {
  const stop = new AbortController();
  let working: Promise<void> | undefined;
  const look = () => {
    working ??= lookForArrival(deps, stop.signal)
      .catch((err: unknown) =>
        deps.log({ level: 'error', msg: 'could not look for a move', error: reasonOf(err) }),
      )
      .finally(() => {
        working = undefined;
      });
  };
  look();
  const timer = setInterval(look, LOOK_EVERY_MS);
  timer.unref();
  return async () => {
    clearInterval(timer);
    stop.abort();
    await working;
  };
}
