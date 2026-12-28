import {
  checkMoveIn,
  finishMoveIn,
  keepArrival,
  LostArrival,
  movedLayout,
  startMoveIn,
  type Arrival,
  type ArrivalChanges,
  type MovedFileName,
  type MoveInEnd,
  type MoveInFinished,
  type MoveInStarted,
  type Transaction,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { FIRST_ADMIN_ROLE } from '../first-admin.js';
import { copyFiles, type FileStopped } from './copy-files.js';
import { copyRows, firstRows, type RowsPlace } from './copy-rows.js';
import { keyOwner, type MoveInDeps } from './deps.js';
import { clearBeforeOpening } from './empty-company.js';
import { oldLms, type OldLms, type Trouble } from './old-lms.js';
import { patiently, type Patience } from './patiently.js';

/** An old LMS that is silent for this long in the last step is worth a word. It is still asked. */
const SAY_AFTER_MS = 15 * 60_000;

/** Why the copy stopped, as the admin is told. */
export type Stopped =
  | Trouble
  | 'other_version'
  | 'locked_key'
  | Exclude<MoveInStarted, 'started'>
  | FileStopped['trouble']
  | Exclude<MoveInFinished['status'], 'finished'>;

export class MoveStopped extends Error {
  constructor(readonly trouble: Stopped) {
    super(`the move stopped: ${trouble}`);
    this.name = 'MoveStopped';
  }
}

type Place = { rows: RowsPlace } | { files: MovedFileName | null };

interface Going {
  deps: MoveInDeps;
  arrival: Arrival;
  old: OldLms;
  key: string;
  patience: Patience;
  keep: (changes: ArrivalChanges, tx?: Transaction) => Promise<void>;
}

/** Pauses the old LMS, and then counts: from here on nothing changes there any more. */
async function begin({ deps, arrival, old, key, patience, keep }: Going): Promise<void> {
  await patiently(() => old.pause(key), patience);
  const { layout, rows: counts, files, bytes } = await patiently(() => old.size(key), patience);
  if (layout !== movedLayout()) {
    throw new MoveStopped('other_version');
  }
  const { rows } = await patiently(() => old.rows(key, 'organisations', null), patience);
  const [company] = rows;
  if (rows.length !== 1 || !company.id) {
    throw new MoveStopped('not_an_lms');
  }
  const { id: arrivingId } = company;
  await deps.db.transaction(async (tx) => {
    const started = await startMoveIn(tx, { adminId: arrival.adminId, company });
    if (started !== 'started') {
      throw new MoveStopped(started);
    }
    const place: Place = { rows: firstRows() };
    await keep({ arrivingId, counts, files, bytes, place, rows: 1 }, tx);
  });
}

async function copy(going: Going, arrival: Arrival): Promise<void> {
  const { deps, old, key, patience, keep } = going;
  const { db, store } = deps;
  const organisationId = arrival.arrivingId as string;
  const place = arrival.place as Place;
  if ('rows' in place) {
    const reached = (tx: Transaction, next: RowsPlace | null, rows: number) =>
      keep({ place: next ? { rows: next } : { files: null }, rows }, tx);
    await copyRows({ db, old, key, organisationId, patience, reached }, place.rows);
  }
  const reached = (file: MovedFileName) => keep({ place: { files: file }, copied: 1 });
  const from = 'files' in place ? place.files : null;
  await copyFiles({ db, old, key, organisationId, store, patience, reached }, from);
}

const endOf = ({ adminId, arrivingId, counts, personId }: Arrival): MoveInEnd => ({
  adminId,
  organisationId: arrivingId as string,
  role: FIRST_ADMIN_ROLE,
  counts,
  ...(personId && { personId }),
});

/** This takes the arrival away too, in the same moment as the company opens. */
async function open({ deps, worker, signal }: MoveInRun, arrival: Arrival): Promise<void> {
  const { db, store, log } = deps;
  const end = endOf(arrival);
  const who = { organisationId: arrival.organisationId, worker };
  await clearBeforeOpening({ db, store, who, signal }, end);
  const ended = await finishMoveIn(db, end);
  if (ended.status !== 'finished') {
    throw new MoveStopped(ended.status);
  }
  if (ended.lost) {
    const msg = 'something was added while a move finished, and went with the empty company';
    log({ level: 'warn', msg, organisationId: arrival.organisationId, lost: ended.lost });
  }
}

/** Reads the arrival again after each step, so a restart and a first run take the same way. */
export type Read = () => Promise<Arrival | undefined>;

async function takeStep(going: Going, arrival: Arrival): Promise<void> {
  const { deps, old, key, patience, keep } = going;
  if (arrival.step === 'copying' && !arrival.arrivingId) {
    await begin(going);
  } else if (arrival.step === 'copying') {
    await copy(going, arrival);
    // In one step, so nothing can be added between the check and the refusal to add anything.
    await deps.db.transaction(async (tx) => {
      const checked = await checkMoveIn(tx, endOf(arrival));
      if (checked.status !== 'ready') {
        throw new MoveStopped(checked.status);
      }
      await keep({ step: 'finishing', personId: checked.personId }, tx);
    });
  } else {
    // The old LMS closes for good first. People can never work in both.
    const enough = { afterMs: deps.sayAfterMs ?? SAY_AFTER_MS };
    await patiently(() => old.finish(key), patience, enough);
    await keep({ step: 'opening' });
  }
}

export interface MoveInRun {
  deps: MoveInDeps;
  arrival: Arrival;
  worker: string;
  signal: AbortSignal;
  read: Read;
}

function goingOn({ deps, arrival, worker, signal }: MoveInRun): Going {
  const { db, box, rules, log, firstWaitMs } = deps;
  const { organisationId, origin } = arrival;
  const key = box.open(arrival, keyOwner(arrival));
  if (!key) {
    throw new MoveStopped('locked_key');
  }
  const onWait = (reason: unknown) =>
    log({ level: 'warn', msg: 'a move waits', reason: reasonOf(reason) });
  const patience: Patience = { signal, onWait, ...(firstWaitMs && { firstWaitMs }) };
  const keep = (changes: ArrivalChanges, tx?: Transaction) =>
    keepArrival(tx ?? db, { organisationId, worker }, changes);
  return { deps, arrival, old: oldLms(origin, rules, signal), key, patience, keep };
}

/** Brings a company here, from wherever the last server stopped, until it is open. */
export async function moveIn(run: MoveInRun): Promise<void> {
  for (let now: Arrival | undefined = run.arrival; now; now = await run.read()) {
    run.signal.throwIfAborted();
    if (now.step === 'canceling') {
      throw new LostArrival();
    }
    // The old LMS is not needed for the last step, and neither is its key.
    await (now.step === 'opening'
      ? open(run, now)
      : takeStep(goingOn({ ...run, arrival: now }), now));
  }
}
