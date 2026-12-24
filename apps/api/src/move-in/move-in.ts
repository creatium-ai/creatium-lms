import {
  checkMoveIn,
  finishMoveIn,
  keepArrival,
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
import { copyFiles } from './copy-files.js';
import { copyRows, firstRows, type RowsPlace } from './copy-rows.js';
import { keyOwner, type MoveInDeps } from './deps.js';
import { oldLms, type OldLms, type Trouble } from './old-lms.js';
import { patiently, type Patience } from './patiently.js';

/** Why the copy stopped, as the admin is told. */
export type Stopped =
  | Trouble
  | 'other_version'
  | 'locked_key'
  | Exclude<MoveInStarted, 'started'>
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

const endOf = ({ adminId, arrivingId, counts }: Arrival): MoveInEnd => ({
  adminId,
  organisationId: arrivingId as string,
  role: FIRST_ADMIN_ROLE,
  counts,
});

function requireFinished({ status }: MoveInFinished): void {
  if (status !== 'finished') {
    throw new MoveStopped(status);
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
    requireFinished(await checkMoveIn(deps.db, endOf(arrival)));
    await keep({ step: 'finishing' });
  } else if (arrival.step === 'finishing') {
    // The old LMS closes for good first. People can never work in both.
    await patiently(() => old.finish(key), patience);
    await keep({ step: 'opening' });
  } else {
    // This takes the arrival away too, in the same moment as the company opens.
    requireFinished(await finishMoveIn(deps.db, endOf(arrival)));
  }
}

export interface MoveInRun {
  deps: MoveInDeps;
  arrival: Arrival;
  worker: string;
  signal: AbortSignal;
  read: Read;
}

/** Brings a company here, from wherever the last server stopped, until it is open. */
export async function moveIn({ deps, arrival, worker, signal, read }: MoveInRun): Promise<void> {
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
  const old = oldLms(origin, rules, signal);
  for (let now: Arrival | undefined = arrival; now; now = await read()) {
    signal.throwIfAborted();
    await takeStep({ deps, arrival: now, old, key, patience, keep }, now);
  }
}
