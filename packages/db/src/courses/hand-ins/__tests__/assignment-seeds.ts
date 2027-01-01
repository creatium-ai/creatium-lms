import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { ASSIGNMENT_ITEM } from '../../../__tests__/module-seeds.js';
import { type TestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { wholeOrganisation } from '../../../unit-scope.js';
import { launchItem } from '../../items/launch.js';
import { handInWork, listHandIns, myHandIns, reviewHandIn, type Review } from '../index.js';

export const ACCEPT: Review = { decision: 'accept', comment: null, score: null };
export const REVISE: Review = { decision: 'revise', comment: 'Add an ending.', score: 40 };

const { attempts, learnerActivity } = schema;
const LONG_AGO = new Date('2026-01-05T10:00:00.000Z');

/** As if this person was last here long ago. `read` says when each place has them last. */
export async function longAway(db: TestDb, { id, userId }: { id: string; userId: string }) {
  const mine = eq(attempts.enrolmentId, id);
  const me = eq(learnerActivity.userId, userId);
  const startedAt = sql`least(${attempts.startedAt}, ${LONG_AGO.toISOString()}::timestamptz)`;
  await db.update(attempts).set({ startedAt, lastActivityAt: LONG_AGO }).where(mine);
  await db.update(learnerActivity).set({ lastActiveAt: LONG_AGO }).where(me);
  const read = async () => {
    const person = await db.select().from(learnerActivity).where(me);
    const course = await db.select().from(attempts).where(mine);
    return [
      ...person.map(({ lastActiveAt }) => lastActiveAt),
      ...course.map(({ lastActivityAt }) => lastActivityAt),
    ];
  };
  return { longAgo: LONG_AGO, read };
}

/** Someone who has opened an assignment, with what they and a trainer can do about it. */
export async function seedAssignment(db: TestDb, org: string, others: InModules['items'] = []) {
  const who = await seedInModules(db, org, [
    ASSIGNMENT_ITEM,
    ...others.map((title) => ({ ...ASSIGNMENT_ITEM, title })),
  ]);
  const { userId, courseId, items } = who;
  const attemptOf = async (itemId: string) => {
    const opened = await launchItem(db, { organisationId: org, userId, courseId, itemId });
    if (opened.status !== 'launched') {
      throw new Error(opened.status);
    }
    return opened.attempt.id;
  };
  const attemptId = await attemptOf(items[0]);
  const mine = { organisationId: org, userId, attemptId };
  const handIn = (body = 'My plan', id: string = randomUUID(), owner: Partial<typeof mine> = {}) =>
    handInWork(db, { ...mine, ...owner, id, format: 'text', body });
  /** Hands in, and answers with the id of that version. */
  const handedIn = async (body?: string) => {
    const id = randomUUID();
    const result = await handIn(body, id);
    if (result.status !== 'handed_in_now') {
      throw new Error(result.status);
    }
    return id;
  };
  const of = { scope: wholeOrganisation(org), courseId };
  return {
    ...who,
    attemptId,
    attemptOf,
    mine,
    of,
    handIn,
    handedIn,
    review: (handInId: string, answer: Review = ACCEPT, scope = of.scope) =>
      reviewHandIn(db, unnamed(org), { ...of, scope, handInId, ...answer }),
    read: () => myHandIns(db, mine),
    list: (show: 'waiting' | 'reviewed' = 'waiting', scope = of.scope) =>
      listHandIns(db, { ...of, scope, show, limit: 50 }),
  };
}
