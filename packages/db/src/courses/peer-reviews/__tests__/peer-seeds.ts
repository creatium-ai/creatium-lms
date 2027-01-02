import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { seedInModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { peerItem } from '../../../__tests__/peer-review-seeds.js';
import { seedPerson, type TestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { wholeOrganisation } from '../../../unit-scope.js';
import {
  handInWork,
  listHandIns,
  myHandIns,
  reviewHandIn,
  type Review,
} from '../../hand-ins/index.js';
import { launchItem } from '../../items/launch.js';
import { giveToSomeone, type PeerResult, sendReview, takeAwayReview, takeWork } from '../index.js';

const answersOf = (points: number) => [{ words: 'The start.' }, { points }];

/** One learner of the course, who opened the assignment. */
async function peer(
  db: TestDb,
  organisationId: string,
  courseId: string,
  itemId: string,
  userId: string,
) {
  const open = async () => {
    const opened = await launchItem(db, { organisationId, userId, courseId, itemId });
    if (opened.status !== 'launched') {
      throw new Error(opened.status);
    }
    return opened.attempt.id;
  };
  const mine = { organisationId, userId, attemptId: await open() };
  const handInId = randomUUID();
  const take = () => takeWork(db, mine);
  const send = (reviewId: string, points = 4, answers = answersOf(points)) =>
    sendReview(db, { ...mine, reviewId, answers });
  return {
    ...mine,
    open,
    handInId,
    handIn: (id = handInId) => handInWork(db, { ...mine, id, format: 'text', body: 'My plan' }),
    read: () => myHandIns(db, mine),
    take,
    send,
    /** Takes the next work and reviews it. */
    reviewNext: async (points = 4) => {
      const { id } = standing(await take()).toReview ?? {};
      if (!id) {
        throw new Error('No work to review');
      }
      return send(id, points);
    },
    isDone: async () => {
      const where = eq(schema.attempts.id, mine.attemptId);
      const [attempt] = await db.select().from(schema.attempts).where(where);
      return attempt.completedAt !== null;
    },
  };
}
export type Peer = Awaited<ReturnType<typeof peer>>;

/** Where somebody is, out of any answer that says so. */
export function standing(result: PeerResult | Awaited<ReturnType<Peer['read']>>) {
  if (result.status !== 'found' || !result.peer) {
    throw new Error(result.status);
  }
  return result.peer;
}

/** So many people who opened an assignment that each reviews `reviews` times. */
export async function seedPeers(db: TestDb, org: string, count: number, reviews = 2) {
  const course = await seedInModules(db, org, [peerItem(reviews)]);
  const { courseId, items } = course;
  const people = [await peer(db, org, courseId, items[0], course.userId)];
  while (people.length < count) {
    const userId = await seedPerson(db, org, { status: 'active' });
    await db.insert(schema.enrolments).values({ organisationId: org, userId, courseId });
    people.push(await peer(db, org, courseId, items[0], userId));
  }
  const of = { scope: wholeOrganisation(org), courseId };
  const trainer = unnamed(org);
  return {
    ...course,
    people,
    of,
    trainer,
    rows: () =>
      db
        .select()
        .from(schema.peerReviews)
        .innerJoin(schema.handIns, eq(schema.handIns.id, schema.peerReviews.handInId))
        .innerJoin(schema.attempts, eq(schema.attempts.id, schema.handIns.attemptId))
        .where(eq(schema.attempts.itemId, items[0])),
    review: (handInId: string, answer: Review) =>
      reviewHandIn(db, trainer, { ...of, handInId, ...answer }),
    give: (handInId: string) => giveToSomeone(db, trainer, { ...of, handInId }),
    takeAway: (handInId: string, reviewId: string) =>
      takeAwayReview(db, trainer, { ...of, handInId, reviewId }),
    list: async (show: 'waiting' | 'reviewed') =>
      (await listHandIns(db, { ...of, show, limit: 50 })).items.map(({ handIn }) => handIn.id),
    remove: (userId: string) =>
      db
        .update(schema.enrolments)
        .set({ removedAt: sql`now()` })
        .where(eq(schema.enrolments.userId, userId)),
  };
}
