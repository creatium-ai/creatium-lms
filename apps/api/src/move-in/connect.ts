import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  cancelArrival,
  isNewLms,
  movedLayout,
  readArrival,
  saveArrival,
  type Arrival,
  type ArrivalEnded,
} from '@open-lms/db';
import { type MoveInBody, type MoveSize } from '@open-lms/contracts';
import { ApiError, reasonOf } from '../errors.js';
import { MOVE_REFUSED } from '../move/refusals.js';
import { placeOfMark } from '../move/storage-mark.js';
import { fromStorage } from '../videos/storage-errors.js';
import { keyOwner, type MoveInDeps } from './deps.js';
import { oldLms, OldLmsTrouble, originOf, type OldLms, type Trouble } from './old-lms.js';

const noLms = () =>
  new ApiError('validation_failed', 'There is no LMS at this address that you can move from.');

const REFUSED: Record<Trouble, () => ApiError> = {
  gone: () => new ApiError('not_found', 'This code does not work. Make a new one in your old LMS.'),
  later: () =>
    new ApiError('provider_unavailable', 'Your old LMS does not answer. Try again in a minute.'),
  not_an_lms: noLms,
  not_allowed: noLms,
  not_paused: noLms,
  file_missing: noLms,
};

const conflict = (message: string) => new ApiError('conflict', message);
const otherVersion = () =>
  conflict('The two LMSs have different versions. Update both, then try again.');
const sameStorage = () =>
  conflict(
    'Both LMSs keep their files in the same storage. Give this one its own, then try again.',
  );
const clearing = () => conflict('The last move is still being cleared up. Try again in a minute.');
const already = () => conflict('An LMS is moving here already.');

async function asked<T>(ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch (err) {
    throw err instanceof OldLmsTrouble ? REFUSED[err.trouble]() : err;
  }
}

/**
 * Tells the old LMS that the move is over, so its people can work again. True only when it says
 * itself that the move is canceled: `gone` may also come from one that closed for good before.
 */
async function tellOld(old: OldLms, key: string, { log }: MoveInDeps): Promise<boolean> {
  try {
    await old.cancel(key);
    return true;
  } catch (err) {
    log({ level: 'warn', msg: 'the old LMS was not told of a cancel', error: reasonOf(err) });
    return false;
  }
}

/**
 * A small file in our own storage, for as long as `ask` runs: an old LMS that sees it too keeps
 * its files in the same place.
 */
async function withMark<T>(
  { store, log }: MoveInDeps,
  ask: (mark: string) => Promise<T>,
): Promise<T> {
  const mark = randomUUID();
  const place = placeOfMark(mark);
  const kept = { length: 1, contentType: 'application/octet-stream' };
  await fromStorage(() => store.put(place, Readable.from([Buffer.from('x')]), kept));
  try {
    return await ask(mark);
  } finally {
    await store.deletePrefix(place).catch((err: unknown) => {
      log({ level: 'warn', msg: 'a mark is still in storage', place, error: reasonOf(err) });
    });
  }
}

/** Asks how much there is, and refuses an LMS that this one cannot take a company from. */
async function sizeOfOld(old: OldLms, key: string, mark: string): Promise<MoveSize> {
  const size = await asked(() => old.size(key, mark));
  if (size.layout !== movedLayout()) {
    throw otherVersion();
  }
  if (size.sameStorage) {
    throw sameStorage();
  }
  return size;
}

export interface Admin {
  id: string;
  organisationId: string;
}

/**
 * Trades the code for the key of the move, and keeps that sealed. Nothing is paused or copied yet.
 * The code works once, so whatever can be refused without it is refused before, also when our own
 * storage does not work.
 */
export async function connectOldLms(
  deps: MoveInDeps,
  { id: adminId, organisationId }: Admin,
  { address, code }: MoveInBody,
): Promise<void> {
  const { db, rules } = deps;
  const origin = await asked(() => Promise.resolve().then(() => originOf(address, rules)));
  const arrival = await readArrival(db, organisationId);
  if (arrival) {
    throw arrival.step === 'canceling' ? clearing() : already();
  }
  if (!(await isNewLms(db, adminId))) {
    throw MOVE_REFUSED.not_empty();
  }
  const whose = { organisationId, origin };
  await withMark(deps, (mark) => useCode(deps, { whose, adminId, code, mark }));
}

interface Connecting {
  whose: Pick<Arrival, 'organisationId' | 'origin'>;
  adminId: string;
  code: string;
  mark: string;
}

/** From here on the code is used up. If anything goes wrong, the old LMS is told to forget it. */
async function useCode(
  deps: MoveInDeps,
  { whose, adminId, code, mark }: Connecting,
): Promise<void> {
  const { db, box, rules } = deps;
  const old = oldLms(whose.origin, rules);
  const { key, company } = await asked(() => old.connect(code));
  try {
    const { rows: counts, files, bytes } = await sizeOfOld(old, key, mark);
    const sealed = box.seal(key, keyOwner(whose));
    const size = { counts, files, bytes, company };
    const saved = await saveArrival(db, { ...whose, adminId, ...size, ...sealed });
    if (saved !== 'saved') {
      throw saved === 'already' ? already() : MOVE_REFUSED.not_empty();
    }
  } catch (err) {
    await tellOld(old, key, deps);
    throw err;
  }
}

async function cancelThere(deps: MoveInDeps, arrival: Arrival): Promise<boolean> {
  const key = deps.box.open(arrival, keyOwner(arrival));
  return key !== undefined && tellOld(oldLms(arrival.origin, deps.rules), key, deps);
}

/**
 * Takes away what arrived, and lets people back into the old LMS. Once the old LMS was asked to
 * close for good, its answer may be lost. Then it has to cancel first, and what arrived stays
 * here unless it says that it did. The files go a moment later: the worker clears them up.
 */
export async function cancelMove(
  deps: MoveInDeps,
  organisationId: string,
): Promise<{ oldLmsKnows: boolean } | Exclude<ArrivalEnded, Arrival>> {
  const { db } = deps;
  const ended = await cancelArrival(db, organisationId);
  if (typeof ended !== 'string') {
    return { oldLmsKnows: await cancelThere(deps, ended) };
  }
  const arrival = ended === 'too_late' && (await readArrival(db, organisationId));
  if (!arrival || arrival.step !== 'finishing' || !(await cancelThere(deps, arrival))) {
    return ended;
  }
  const last = await cancelArrival(db, organisationId, { canceledThere: true });
  return typeof last === 'string' ? last : { oldLmsKnows: true };
}
