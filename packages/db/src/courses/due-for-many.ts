import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { requireOpenCompany } from '../company-access.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { enrolments } from '../schema.js';
import { type Database } from '../sign-in.js';
import { wholeOrganisation } from '../unit-scope.js';
import { hasPassed, sameInstant } from './access-end.js';
import { stillOpen } from './access.js';
import { type Among, enrolledAmong } from './course-scope.js';
import { dueEarlierByRules } from './due.js';
import { dueRecord } from './enrolment-records.js';
import { standsAs, type LearnerStatus } from './learner-status.js';

/** People one by one, or those of the list of learners that a filter leaves. */
export type ManyPeople = { people: readonly string[] } | ({ status: LearnerStatus } & Among);

export interface DueForMany {
  courseId: string;
  dueAt: Date | null;
  who: ManyPeople;
}

/** Why someone keeps the date they have: the first of these that is true of them. */
export const LEFT_ALONE = [
  'notEnrolled',
  'finished',
  'accessEnded',
  'dueElsewhere',
  'alreadySo',
  'accessEndsBefore',
] as const;
export type LeftAlone = Record<(typeof LEFT_ALONE)[number], number>;

export interface DueLook {
  /** How many people get the date as their own. */
  changes: number;
  /** How many of those have an earlier one from a group, team or finished course, which counts. */
  keepEarlier: number;
  left: LeftAlone;
  /** What was seen of the people it changes. Any other key means that something changed since. */
  seen: string;
}

const COLUMNS = {
  id: enrolments.id,
  userId: enrolments.userId,
  courseId: enrolments.courseId,
  byHand: enrolments.byHand,
  dueAt: enrolments.dueAt,
  endsAt: enrolments.endsAt,
  completedAt: enrolments.completedAt,
  isOpen: sql<boolean>`${stillOpen(sql`enrolments`)}`,
};

const peopleOf = (organisationId: string, who: ManyPeople) =>
  'people' in who
    ? inArray(enrolments.userId, [...who.people])
    : and(enrolledAmong(wholeOrganisation(organisationId), who), standsAs(who.status));

/** Everyone it is about who is enrolled, in one order for every writer. */
const enrolled = (db: Database, organisationId: string, { courseId, dueAt, who }: DueForMany) =>
  db
    .select({ ...COLUMNS, keepsEarlier: dueEarlierByRules(dueAt) })
    .from(enrolments)
    .where(
      and(
        eq(enrolments.organisationId, organisationId),
        eq(enrolments.courseId, courseId),
        isNull(enrolments.removedAt),
        peopleOf(organisationId, who),
      ),
    )
    .orderBy(asc(enrolments.userId));

type Row = Awaited<ReturnType<typeof enrolled>>[number];

/** Null for someone who gets the date. */
function whyLeft(row: Row, dueAt: Date | null): keyof LeftAlone | null {
  if (row.completedAt) {
    return 'finished';
  }
  if (!row.isOpen) {
    return 'accessEnded';
  }
  if (!row.byHand) {
    return 'dueElsewhere';
  }
  if (sameInstant(row.dueAt, dueAt)) {
    return 'alreadySo';
  }
  return dueAt && row.endsAt && dueAt > row.endsAt ? 'accessEndsBefore' : null;
}

/** The people it changes, the date each has now and whether an earlier one counts, and the new date. */
function keyOf(changed: readonly Row[], dueAt: Date | null): string {
  const seen = changed.map((row) => [row.id, row.dueAt?.getTime() ?? null, row.keepsEarlier]);
  return createHash('sha256')
    .update(JSON.stringify([dueAt?.getTime() ?? null, seen]))
    .digest('hex');
}

function weigh(rows: readonly Row[], { who, dueAt }: DueForMany) {
  const left = Object.fromEntries(LEFT_ALONE.map((why) => [why, 0])) as LeftAlone;
  const changed: Row[] = [];
  for (const row of rows) {
    const why = whyLeft(row, dueAt);
    if (why === null) {
      changed.push(row);
    } else {
      left[why] += 1;
    }
  }
  if ('people' in who) {
    left.notEnrolled = new Set(who.people.map((id) => id.toLowerCase())).size - rows.length;
  }
  const keepEarlier = changed.filter((row) => row.keepsEarlier).length;
  return { changed, keepEarlier, left, seen: keyOf(changed, dueAt) };
}

export type DueLookResult = { status: 'looked'; look: DueLook } | { status: 'due_passed' };

/** What the change would do, without doing it. */
export const lookAtDueForMany = (
  db: Database,
  organisationId: string,
  asked: DueForMany,
): Promise<DueLookResult> =>
  db.transaction(
    async (tx) => {
      if (await hasPassed(tx, asked.dueAt)) {
        return { status: 'due_passed' };
      }
      const { changed, ...look } = weigh(await enrolled(tx, organisationId, asked), asked);
      return { status: 'looked', look: { changes: changed.length, ...look } };
    },
    { accessMode: 'read only' },
  );

/**
 * `changed_since`: the people or their dates are not what the caller was shown. `busy`: something
 * else held them for too long. After anything but `saved` nothing was written.
 */
export type DueForManyResult =
  | { status: 'saved'; changed: number; keepEarlier: number; left: LeftAlone }
  | { status: 'not_allowed' | 'due_passed' | 'too_many' | 'changed_since' | 'busy' };

interface Asked extends DueForMany {
  seen: string;
  /** The most people one change may move. */
  limit: number;
}

async function write(tx: Transaction, actor: PeopleActor, asked: Asked, changed: readonly Row[]) {
  const { courseId, dueAt } = asked;
  const ids = sql.param(changed.map(({ id }) => id));
  await tx
    .update(enrolments)
    .set({ dueAt })
    .where(sql`${enrolments.id} = any (${ids}::uuid[])`);
  const due = dueAt === null ? 'none' : 'fixed';
  await recordAudit(tx, actor, [
    {
      action: 'course.due_dates_changed',
      targetId: courseId,
      details: { people: String(changed.length), due },
    },
    ...changed.map((row) => dueRecord({ ...row, dueAt })),
  ]);
}

async function changeAll(
  tx: Transaction,
  actor: PeopleActor,
  policy: PeoplePolicy,
  asked: Asked,
): Promise<DueForManyResult> {
  const { organisationId } = actor;
  if (!(await openScene(tx, actor, policy))) {
    return { status: 'not_allowed' };
  }
  if (await hasPassed(tx, asked.dueAt)) {
    return { status: 'due_passed' };
  }
  // As for a file of assignments: whoever enrolls or removes people waits here, and so does a move
  // that closes the company.
  await tx.execute(sql`select enrolment_rules_lock(${organisationId})`);
  await requireOpenCompany(tx, organisationId);
  const rows = await enrolled(tx, organisationId, asked).for('no key update');
  const { changed, keepEarlier, left, seen } = weigh(rows, asked);
  if (changed.length === 0) {
    // Nothing is left to do, which is also how the same change looks when it is sent once more.
    return { status: 'saved', changed: 0, keepEarlier, left };
  }
  if (seen !== asked.seen) {
    return { status: 'changed_since' };
  }
  if (changed.length > asked.limit) {
    return { status: 'too_many' };
  }
  await write(tx, actor, asked, changed);
  return { status: 'saved', changed: changed.length, keepEarlier, left };
}

/**
 * Gives everyone the date the caller was shown the count of, or nobody. Reminders read the date
 * anew each time they look, so a change sends none by itself.
 */
export async function changeDueForMany(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  asked: Asked,
): Promise<DueForManyResult> {
  try {
    return await changeByHand(db, (tx) => changeAll(tx, actor, policy, asked));
  } catch (err) {
    if (isBusy(err)) {
      return { status: 'busy' };
    }
    throw err;
  }
}
