import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import { findMeetingServer } from '../../meeting-server.js';
import { courseItems, courses, sessionDates, sessionSignUps } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { recordDate } from './dates-log.js';
import {
  type DateOf,
  differing,
  holdDate,
  isComing,
  ofLesson,
  type SessionDateRow,
  type SessionDateValues,
  VALUES,
} from './rows.js';
import { isNear } from './remind.js';
import { settleDate } from './settle.js';
import { peopleOn, spokenLesson, spokenTime, tell } from './tell.js';

/** Dates to come, of one lesson. The same bound as the API's shapes. */
const MAX_COMING = 100;

/**
 * `past`: it would start before now, or has started. `taken`: the id stands for another date.
 * `changed`: somebody changed it since the author opened it. `no_room`: the company has no meeting
 * server to put it on. Nothing was written.
 */
export type PlanResult =
  | { status: 'saved'; dateId: string }
  | { status: 'not_found' | 'past' | 'full' | 'taken' | 'changed' | 'canceled' | 'no_room' };

export type NewSessionDate = DateOf & { itemId: string; values: SessionDateValues };

const isPast = (date: Date): boolean => date.getTime() <= Date.now();

/** Held, so that two authors adding at once are counted one after the other. */
async function holdLesson(tx: Transaction, wanted: NewSessionDate) {
  const { organisationId, courseId, itemId } = wanted;
  const [lesson] = await tx
    .select({ id: courseItems.id })
    .from(courseItems)
    .innerJoin(courses, eq(courses.id, courseItems.courseId))
    .where(and(eq(courseItems.id, itemId), ofLesson(organisationId, courseId)))
    .for('no key update', { of: courseItems });
  return lesson as typeof lesson | undefined;
}

/** A date cannot be moved into a room that no server makes. One that is in it already stays. */
const lacksRoom = async (
  tx: Transaction,
  organisationId: string,
  { inMeetingRoom }: SessionDateValues,
  before?: SessionDateRow,
): Promise<boolean> =>
  !!inMeetingRoom &&
  !before?.inMeetingRoom &&
  (await findMeetingServer(tx, organisationId)) === undefined;

export const addSessionDate = (
  db: Database,
  actor: AuditActor,
  wanted: NewSessionDate,
): Promise<PlanResult> =>
  db.transaction(async (tx) => {
    const { organisationId, courseId, dateId, itemId, values } = wanted;
    if (!(await holdLesson(tx, wanted))) {
      return { status: 'not_found' };
    }
    const [before] = await tx.select().from(sessionDates).where(eq(sessionDates.id, dateId));
    if (before as typeof before | undefined) {
      const same = before.itemId === itemId && differing(before, values, VALUES).length === 0;
      return same ? { status: 'saved', dateId } : { status: 'taken' };
    }
    if (isPast(values.startsAt)) {
      return { status: 'past' };
    }
    const coming = and(eq(sessionDates.itemId, itemId), isComing(sql`session_dates`));
    if ((await tx.$count(sessionDates, coming)) >= MAX_COMING) {
      return { status: 'full' };
    }
    if (await lacksRoom(tx, organisationId, values)) {
      return { status: 'no_room' };
    }
    await tx.insert(sessionDates).values({ id: dateId, organisationId, itemId, ...values });
    await recordDate(tx, actor, 'added', { courseId, itemId, ...values });
    return { status: 'saved', dateId };
  });

type Held = NonNullable<Awaited<ReturnType<typeof holdDate>>>;

const mayChange = ({ date, coming }: Held) => {
  if (date.canceledAt) {
    return 'canceled';
  }
  return coming ? undefined : 'past';
};

/** What people who signed up have to know. A new number of places or a new trainer is no news. */
const NEWS = ['startsAt', 'endsAt', 'place', 'link', 'inMeetingRoom'] as const;

async function tellOfChange(
  tx: Transaction,
  courseId: string,
  { date: before, lesson }: Held,
  date: SessionDateRow,
): Promise<void> {
  const news = differing(before, date, NEWS);
  if (news.length === 0) {
    return;
  }
  const isMoved = news.some((key) => key === 'startsAt' || key === 'endsAt');
  const [title, message] = isMoved
    ? ['New time for your session', `is now on ${spokenTime(date)}.`]
    : ['New place for your session', `on ${spokenTime(date)} is in another place.`];
  await tell(tx, {
    organisationId: date.organisationId,
    courseId,
    title,
    message: `${spokenLesson(lesson.title)} ${message} Open the course to see it.`,
    userIds: await peopleOn(tx, date.id),
  });
}

export interface ChangedSessionDate extends DateOf {
  /** That of the date as the author opened it. */
  revision: number;
  values: SessionDateValues;
}

async function write(tx: Transaction, held: Held, values: SessionDateValues) {
  const isMoved = differing(held.date, values, ['startsAt']).length > 0;
  const [date] = await tx
    .update(sessionDates)
    .set({
      ...values,
      revision: held.date.revision + 1,
      // Within a day of the start, the news of the new time is the reminder.
      ...(isMoved && {
        remindedAt: sql`case when ${isNear(sql`${values.startsAt.toISOString()}::timestamptz`)} then now() end`,
      }),
    })
    .where(eq(sessionDates.id, held.date.id))
    .returning();
  if (differing(held.date, values, ['startsAt', 'inMeetingRoom']).length > 0) {
    // Someone may have come early. That was for the time or the room before this change.
    await tx
      .update(sessionSignUps)
      .set({ joinedAt: null })
      .where(eq(sessionSignUps.dateId, held.date.id));
  }
  return date;
}

/** Changes a date to come. More places go to those who wait; fewer take nobody's away. */
export const changeSessionDate = (
  db: Database,
  actor: AuditActor,
  { revision, values, ...of }: ChangedSessionDate,
): Promise<PlanResult> =>
  db.transaction(async (tx) => {
    const held = await holdDate(tx, of);
    if (!held) {
      return { status: 'not_found' };
    }
    const why = mayChange(held);
    if (why) {
      return { status: why };
    }
    const saved = { status: 'saved', dateId: held.date.id } as const;
    if (differing(held.date, values, VALUES).length === 0) {
      return saved;
    }
    if (held.date.revision !== revision) {
      return { status: 'changed' };
    }
    if (isPast(values.startsAt)) {
      return { status: 'past' };
    }
    if (await lacksRoom(tx, of.organisationId, values, held.date)) {
      return { status: 'no_room' };
    }
    const date = await write(tx, held, values);
    await recordDate(tx, actor, 'changed', { courseId: of.courseId, ...date });
    await tellOfChange(tx, of.courseId, held, date);
    await settleDate(tx, date, { courseId: of.courseId, title: held.lesson.title });
    return saved;
  });

/** Cancels a date to come, once. Who was signed up stays on it, and is told. */
export const cancelSessionDate = (
  db: Database,
  actor: AuditActor,
  of: DateOf,
): Promise<PlanResult> =>
  db.transaction(async (tx) => {
    const held = await holdDate(tx, of);
    if (!held) {
      return { status: 'not_found' };
    }
    const { date, lesson } = held;
    const why = mayChange(held);
    if (why) {
      return why === 'canceled' ? { status: 'saved', dateId: date.id } : { status: why };
    }
    await tx
      .update(sessionDates)
      .set({ canceledAt: sql`now()`, revision: date.revision + 1 })
      .where(eq(sessionDates.id, date.id));
    await recordDate(tx, actor, 'canceled', { courseId: of.courseId, ...date });
    await tell(tx, {
      organisationId: of.organisationId,
      courseId: of.courseId,
      title: 'Your session is canceled',
      message: `${spokenLesson(lesson.title)} on ${spokenTime(date)} is canceled. Open the course to choose another date.`,
      userIds: await peopleOn(tx, date.id),
    });
    return { status: 'saved', dateId: date.id };
  });
