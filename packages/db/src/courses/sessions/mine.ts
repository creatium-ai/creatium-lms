import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { sessionDates, sessionSignUps } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdAccess } from '../access.js';
import { holdAttempt } from '../items/total.js';
import { type AttemptOwner } from '../progress.js';
import { rowsOf } from '../raw.js';
import { countOf, isComing, type SessionDateRow, type SignUpRow } from './rows.js';
import { settleDate } from './settle.js';
import { type Refusal, refusalOf, type Standing, standingOf } from './standing.js';

/** A date as its learner sees it. `mine` is null without a sign-up. */
export interface MyDate {
  date: SessionDateRow;
  going: number;
  waiting: number;
  mine: Pick<SignUpRow, 'state' | 'mark'> | null;
}

export interface MySessionDates {
  /** That of the lesson. */
  title: string;
  dates: MyDate[];
  /** The lesson is done, so there is nothing left to choose. */
  done: boolean;
}

export type MySessionsResult = ({ status: 'found' } & MySessionDates) | { status: Refusal };

/** `gone`: no date of this lesson that can still be chosen. `full`: it has no free place. */
export type ChooseResult = MySessionsResult | { status: 'gone' | 'full' | 'done' };

/** Those to come, and those the learner was on: a canceled one only until it would have begun. */
async function datesFor(db: Database, attemptId: string, { itemId, title, done }: Standing) {
  const mine = and(
    eq(sessionSignUps.dateId, sessionDates.id),
    eq(sessionSignUps.attemptId, attemptId),
  );
  const ofMine = sql`(${sessionSignUps.id} is not null
    and (${sessionDates.canceledAt} is null or ${sessionDates.startsAt} > now()))`;
  const dates = await db
    .select({
      date: sessionDates,
      going: countOf('going'),
      waiting: countOf('waiting'),
      mine: { state: sessionSignUps.state, mark: sessionSignUps.mark },
    })
    .from(sessionDates)
    .leftJoin(sessionSignUps, mine)
    .where(
      and(eq(sessionDates.itemId, itemId), sql`(${isComing(sql`session_dates`)} or ${ofMine})`),
    )
    .orderBy(asc(sessionDates.startsAt), asc(sessionDates.id));
  return { status: 'found' as const, title, dates, done };
}

export async function mySessions(db: Database, owner: AttemptOwner): Promise<MySessionsResult> {
  const found = await standingOf(db, owner);
  const refused = refusalOf(found);
  return refused || !found
    ? { status: refused ?? 'not_found' }
    : datesFor(db, owner.attemptId, found);
}

/**
 * What the learner is on and can still leave: at most one place, and one date they wait for, which
 * `choose` sees to.
 */
const openSignUps = (tx: Transaction, attemptId: string) =>
  rowsOf<Pick<SignUpRow, 'id' | 'dateId' | 'state'>>(
    tx,
    sql`select s.id::text as "id", s.date_id::text as "dateId", s.state as "state"
        from session_sign_ups s join session_dates d on d.id = s.date_id
        where s.attempt_id = ${attemptId} and s.mark is null and ${isComing()}`,
  );

/** In the order of their ids, so that two people who swap dates do not wait for each other. */
const holdDates = (tx: Transaction, itemId: string, ids: readonly string[]) =>
  tx
    .select({ date: sessionDates, coming: sql<boolean>`${isComing(sql`session_dates`)}` })
    .from(sessionDates)
    .where(and(eq(sessionDates.itemId, itemId), inArray(sessionDates.id, [...ids])))
    .orderBy(asc(sessionDates.id))
    .for('no key update');

const isFull = async (tx: Transaction, { id, places }: SessionDateRow): Promise<boolean> =>
  places !== null &&
  (await tx.$count(
    sessionSignUps,
    and(eq(sessionSignUps.dateId, id), eq(sessionSignUps.state, 'going')),
  )) >= places;

const isOn = async (tx: Transaction, dateId: string, attemptId: string): Promise<boolean> =>
  (await tx.$count(
    sessionSignUps,
    and(eq(sessionSignUps.dateId, dateId), eq(sessionSignUps.attemptId, attemptId)),
  )) > 0;

export interface Choice extends AttemptOwner {
  /** Null gives up what the learner had. */
  dateId: string | null;
  waitlist: boolean;
  /** With null: only this date is given up, and not all they had. */
  leaves?: string;
}

/** Puts the learner on the date, which the caller holds and has settled. */
async function takePlace(
  tx: Transaction,
  { organisationId, attemptId, waitlist }: Choice,
  date: SessionDateRow,
): Promise<'full' | SignUpRow['state']> {
  const full = await isFull(tx, date);
  if (full && !waitlist) {
    return 'full';
  }
  const state = full ? 'waiting' : 'going';
  await tx.insert(sessionSignUps).values({
    organisationId,
    dateId: date.id,
    attemptId,
    state,
    // Later than that of everyone who held the date before, which the start of this is not.
    signedUpAt: sql`clock_timestamp()`,
  });
  return state;
}

interface Choosing<C = Choice> {
  choice: C;
  held: Awaited<ReturnType<typeof holdDates>>;
  lesson: Standing;
}

/** Puts the learner on the date. `stays`: that is where the learner was already. */
async function enter(
  tx: Transaction,
  { choice, held, lesson }: Choosing<Choice & { dateId: string }>,
) {
  const { attemptId, dateId } = choice;
  const wanted = held.find(({ date }) => date.id === dateId);
  if (!wanted?.coming) {
    return 'gone';
  }
  if (await isOn(tx, dateId, attemptId)) {
    const open = await openSignUps(tx, attemptId);
    return open.some((row) => row.dateId === dateId) ? 'stays' : 'gone';
  }
  if (lesson.done) {
    return 'done';
  }
  // Whoever waits comes first, and whoever lost the course no longer takes a place.
  await settleDate(tx, wanted.date, lesson);
  return takePlace(tx, choice, wanted.date);
}

/**
 * Gives up what the new choice takes the place of, and passes the places on to those who wait. To
 * wait for a date gives up no place: that stays theirs until the other one is.
 */
async function leave(
  tx: Transaction,
  { choice, held, lesson }: Choosing,
  got: SignUpRow['state'] | undefined,
): Promise<void> {
  const [entered, only] = [choice.dateId?.toLowerCase(), choice.leaves?.toLowerCase()];
  // Read now: a place may have moved on while this waited for the dates.
  const open = (await openSignUps(tx, choice.attemptId)).filter(
    ({ dateId, state }) =>
      dateId !== entered &&
      (got !== 'waiting' || state === 'waiting') &&
      (got !== undefined || only === undefined || dateId === only),
  );
  for (const { id, dateId } of open) {
    await tx.delete(sessionSignUps).where(eq(sessionSignUps.id, id));
    const date = held.find((one) => one.date.id === dateId && one.coming)?.date;
    if (date) {
      await settleDate(tx, date, lesson);
    }
  }
}

async function choose(
  tx: Transaction,
  choice: Choice,
  lesson: Standing,
): Promise<'gone' | 'full' | 'done' | undefined> {
  const before = await openSignUps(tx, choice.attemptId);
  const dateId = choice.dateId?.toLowerCase();
  const ids = [...before.map((row) => row.dateId), ...(dateId ? [dateId] : [])];
  const held = ids.length > 0 ? await holdDates(tx, lesson.itemId, ids) : [];
  const answer = dateId
    ? await enter(tx, { held, lesson, choice: { ...choice, dateId } })
    : undefined;
  if (answer === 'gone' || answer === 'full' || answer === 'done') {
    return answer;
  }
  if (answer !== 'stays') {
    await leave(tx, { held, lesson, choice }, answer);
  }
  return undefined;
}

/**
 * Signs the caller up for one date in place of the one they had, or gives that up. Who waits for a
 * full date keeps the place they have until the other one is theirs. The attempt and the enrolment
 * are held, and then the dates, so the last place is given once. A refusal leaves them on the date
 * they had.
 */
export const chooseSession = (db: Database, choice: Choice): Promise<ChooseResult> =>
  db.transaction(async (tx) => {
    const early = await standingOf(tx, choice);
    if (!early) {
      return { status: 'not_found' };
    }
    await holdAttempt(tx, sql`${choice.attemptId}::uuid`);
    await holdAccess(tx, sql`${early.enrolmentId}::uuid`);
    const found = await standingOf(tx, choice);
    const refused = refusalOf(found);
    if (refused || !found) {
      return { status: refused ?? 'not_found' };
    }
    const why = await choose(tx, choice, found);
    return why ? { status: why } : datesFor(tx, choice.attemptId, found);
  });
