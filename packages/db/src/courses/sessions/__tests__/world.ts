import { eq } from 'drizzle-orm';
import { seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { LINK_ITEM, SESSION_ITEM } from '../../../__tests__/module-seeds.js';
import { seedSessionDate } from '../../../__tests__/session-seeds.js';
import { seedPerson, type TestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { wholeOrganisation } from '../../../unit-scope.js';
import { launchItem } from '../../items/launch.js';
import { chooseSession, markAttendance, mySessions, type Marking } from '../index.js';

const { enrolments, notificationReceipts, notifications, sessionDates, sessionSignUps } = schema;
const HOUR = 60 * 60 * 1000;

/** A course with one classroom session, and other lessons if asked. Nobody has signed up. */
export async function seedSession(db: TestDb, org: string, others: InModules['items'] = []) {
  const who = await seedInModules(db, org, [
    SESSION_ITEM,
    ...others.map((title) => ({ ...LINK_ITEM, title })),
  ]);
  const { courseId, items } = who;
  const [itemId] = items;
  const scope = wholeOrganisation(org);

  const date = (
    values: Omit<Parameters<typeof seedSessionDate>[1], 'organisationId' | 'itemId'> = {},
  ) => seedSessionDate(db, { organisationId: org, itemId, ...values });

  /** Someone of the course who has opened the lesson, with what they can do there. */
  const learner = async (userId: string, enrolmentId: string) => {
    const opened = await launchItem(db, { organisationId: org, userId, courseId, itemId });
    if (opened.status !== 'launched') {
      throw new Error(opened.status);
    }
    const owner = { organisationId: org, userId, attemptId: opened.attempt.id };
    return {
      userId,
      enrolmentId,
      attemptId: owner.attemptId,
      choose: (dateId: string | null, waitlist = false) =>
        chooseSession(db, { ...owner, dateId, waitlist }),
      /** Gives up this date, and keeps another one. */
      leave: (dateId: string) =>
        chooseSession(db, { ...owner, dateId: null, waitlist: false, leaves: dateId }),
      read: () => mySessions(db, owner),
      news: async () => {
        const rows = await db
          .select({ title: notifications.title })
          .from(notificationReceipts)
          .innerJoin(notifications, eq(notifications.id, notificationReceipts.notificationId))
          .where(eq(notificationReceipts.userId, userId))
          .orderBy(notifications.sendAt);
        return rows.map(({ title }) => title);
      },
    };
  };

  /** The first learner once more, who opened the lesson again in the round of a renewal. */
  const again = () => learner(who.userId, who.id);

  const another = async () => {
    const userId = await seedPerson(db, org, { status: 'active' });
    const [enrolment] = await db
      .insert(enrolments)
      .values({ organisationId: org, userId, courseId })
      .returning();
    return learner(userId, enrolment.id);
  };

  /** Who is on a date, in the order they signed up, and how. */
  const line = async (dateId: string) => {
    const rows = await db
      .select()
      .from(sessionSignUps)
      .where(eq(sessionSignUps.dateId, dateId))
      .orderBy(sessionSignUps.signedUpAt);
    return rows.map(({ attemptId, state }) => ({ attemptId, state }));
  };

  const signUpOf = async (attemptId: string, dateId: string) => {
    const rows = await db
      .select()
      .from(sessionSignUps)
      .where(eq(sessionSignUps.attemptId, attemptId));
    const found = rows.find((row) => row.dateId === dateId);
    if (!found) {
      throw new Error('not signed up');
    }
    return found;
  };

  /** The date has come: nobody can choose it any more, and its people can be marked. */
  const begin = async (dateId: string) => {
    const startsAt = new Date(Date.now() - HOUR);
    await db
      .update(sessionDates)
      .set({ startsAt, endsAt: new Date(Date.now() + HOUR) })
      .where(eq(sessionDates.id, dateId));
  };

  const mark = (
    dateId: string,
    answer: Pick<Marking, 'mark' | 'signUpId'>,
    { by = null as string | null, over = scope } = {},
  ) =>
    markAttendance(db, { ...unnamed(org), id: by }, { scope: over, courseId, dateId, ...answer });

  return {
    ...who,
    itemId,
    scope,
    date,
    first: await learner(who.userId, who.id),
    again,
    another,
    line,
    signUpOf,
    begin,
    mark,
  };
}
export type SeededSession = Awaited<ReturnType<typeof seedSession>>;
