import {
  cancelArrival,
  isNewLms,
  movedLayout,
  readArrival,
  saveArrival,
  type Arrival,
  type ArrivalEnded,
} from '@open-lms/db';
import { type MoveInBody } from '@open-lms/contracts';
import { ApiError, reasonOf } from '../errors.js';
import { MOVE_REFUSED } from '../move/refusals.js';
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

const otherVersion = () =>
  new ApiError('conflict', 'The two LMSs have different versions. Update both, then try again.');
const already = () => new ApiError('conflict', 'An LMS is moving here already.');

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

export interface Admin {
  id: string;
  organisationId: string;
}

/**
 * Trades the code for the key of the move, and keeps that sealed. Nothing is paused or copied yet.
 * The code works once, so whatever can be refused without it is refused before.
 */
export async function connectOldLms(
  deps: MoveInDeps,
  { id: adminId, organisationId }: Admin,
  { address, code }: MoveInBody,
): Promise<void> {
  const { db, box, rules } = deps;
  const origin = await asked(() => Promise.resolve().then(() => originOf(address, rules)));
  if (await readArrival(db, organisationId)) {
    throw already();
  }
  if (!(await isNewLms(db, adminId))) {
    throw MOVE_REFUSED.not_empty();
  }
  const old = oldLms(origin, rules);
  const { key, company } = await asked(() => old.connect(code));
  try {
    const { layout, rows: counts, files, bytes } = await asked(() => old.size(key));
    if (layout !== movedLayout()) {
      throw otherVersion();
    }
    const whose = { organisationId, origin };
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

/** The rows are gone with their company, and storage is asked for its files by their place. */
async function forgetFiles({ store, log }: MoveInDeps, { arrivingId }: Arrival): Promise<void> {
  for (const kind of arrivingId ? ['videos', 'scorm', 'cmi5'] : []) {
    await store.deletePrefix(`${kind}/${arrivingId}/`).catch((err: unknown) => {
      log({ level: 'warn', msg: 'files of a canceled move stay', kind, error: reasonOf(err) });
    });
  }
}

/**
 * Takes away what arrived, and lets people back into the old LMS. Once the old LMS was asked to
 * close for good, its answer may be lost. Then it has to cancel first, and what arrived stays
 * here unless it says that it did.
 */
export async function cancelMove(
  deps: MoveInDeps,
  organisationId: string,
): Promise<{ oldLmsKnows: boolean } | Exclude<ArrivalEnded, Arrival>> {
  const { db } = deps;
  const ended = await cancelArrival(db, organisationId);
  if (typeof ended !== 'string') {
    const oldLmsKnows = await cancelThere(deps, ended);
    await forgetFiles(deps, ended);
    return { oldLmsKnows };
  }
  const arrival = ended === 'too_late' && (await readArrival(db, organisationId));
  if (!arrival || arrival.step !== 'finishing' || !(await cancelThere(deps, arrival))) {
    return ended;
  }
  const last = await cancelArrival(db, organisationId, { canceledThere: true });
  if (typeof last === 'string') {
    return last;
  }
  await forgetFiles(deps, last);
  return { oldLmsKnows: true };
}
