import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt, setHidden } from '../../../__tests__/course-item-seeds.js';
import { expiresIn, giveCertificates, renew } from '../../../__tests__/renewal-seeds.js';
import { peerItem } from '../../../__tests__/peer-review-seeds.js';
import { judgeByAverage } from '../../../__tests__/pass-grade-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { myNotifications } from '../../../notifications/read.js';
import * as schema from '../../../schema.js';
import { readCourseGrading } from '../../course-grades.js';
import { correctGrade, findLessonToCorrect } from '../../grade-corrections/index.js';
import { peopleInBook, placesOf } from '../../grade-corrections/places.js';
import { findHandIn } from '../../hand-ins/index.js';
import { listKeptResults } from '../../scores.js';
import { findCourseModules, saveCourseModules } from '../../modules/index.js';
import { giveToSomeone, peersOf } from '../index.js';
import { type Peer, seedPeers, standing } from './peer-seeds.js';

let t: OpenTestDb;
let org: string;
const ACCEPT = { decision: 'accept', comment: null, score: null } as const;
const REVISE = { decision: 'revise', comment: 'Add an ending.', score: null } as const;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const nextOf = async (who: Peer) => standing(await who.read()).next;
const allHandIn = async (people: readonly Peer[]) => {
  for (const who of people) {
    await who.handIn();
  }
};

describe('an assignment that learners review', () => {
  it('goes from handing in, to reviewing one at a time, to done', async () => {
    const a = await seedPeers(t.db, org, 3);
    const [ann, ben, cem] = a.people;
    expect(await nextOf(ann)).toBe('hand_in');
    await ann.handIn();
    expect(await nextOf(ann)).toBe('no_work');
    await ben.handIn();
    await cem.handIn();
    expect(await nextOf(ann)).toBe('take');
    const taken = standing(await ann.take());
    expect(taken).toMatchObject({ next: 'review', asked: 2, given: 0 });
    expect(taken.toReview).toMatchObject({ format: 'text', body: 'My plan' });
    // The one they have, and not one more.
    expect(standing(await ann.take()).toReview).toEqual(taken.toReview);
    await ann.send(taken.toReview?.id ?? '');
    await ann.reviewNext();
    expect(standing(await ann.read())).toMatchObject({ next: 'reviews', given: 2, got: 0 });
    for (const who of [ben, cem, ben, cem]) {
      await who.reviewNext();
    }
    for (const who of a.people) {
      expect([await nextOf(who), await who.isDone()]).toEqual(['done', true]);
    }
    expect(await finishedAt(t.db, a.id)).not.toBeNull();
    const rows = await a.rows();
    const pairs = rows.map(({ peer_reviews: p, attempts: author }) => [
      author.id,
      p.reviewerAttemptId,
    ]);
    expect(pairs.every(([author, by]) => author !== by)).toBe(true);
    expect(new Set(pairs.map(String)).size).toBe(6);
  });

  it('never tells a learner who is on the other side', async () => {
    const a = await seedPeers(t.db, org, 2, 1);
    await allHandIn(a.people);
    const [ann, ben] = a.people;
    const taken = JSON.stringify(await ann.take());
    for (const secret of [ben.userId, ben.attemptId, ben.handInId]) {
      expect(taken).not.toContain(secret);
    }
    await ann.reviewNext();
    const got = await ben.read();
    expect(got).toMatchObject({ received: [{ handInId: ben.handInId }] });
    for (const secret of [ann.userId, ann.attemptId, ann.handInId]) {
      expect(JSON.stringify(got)).not.toContain(secret);
    }
  });

  it('takes a review once, from who was given it, and with the answers that are asked', async () => {
    const a = await seedPeers(t.db, org, 3, 1);
    await allHandIn(a.people);
    const [ann, ben] = a.people;
    const id = standing(await ann.take()).toReview?.id ?? '';
    expect(await ben.send(id)).toEqual({ status: 'not_found' });
    const swapped = [{ points: 3 }, { words: 'Good' }] as never;
    expect(await ann.send(id, 3, swapped)).toEqual({ status: 'other_questions' });
    expect(await ann.send(id, 3)).toMatchObject({ status: 'found' });
    expect(await ann.send(id, 3)).toMatchObject({ status: 'found', events: [] });
    expect(await ann.send(id, 5)).toEqual({ status: 'sent' });
  });

  it('gives work to somebody else when it is not reviewed for a week', async () => {
    const a = await seedPeers(t.db, org, 3, 1);
    const [ann, ben, cem] = a.people;
    await ann.handIn();
    await ben.handIn();
    await ann.take();
    await cem.handIn();
    await cem.reviewNext();
    // Ann holds the work of Ben, so Cem got hers, and only Cem's own is left for Ben.
    expect(await a.rows()).toHaveLength(2);
    await t.db.execute(sql`update peer_reviews set given_at = now() - interval '8 days'
      where reviewer_attempt_id = ${ann.attemptId}`);
    await ben.reviewNext();
    expect(standing(await cem.read())).toMatchObject({ next: 'done', canGiveMore: true });
    const [first] = (await a.rows()).filter(
      (row) => row.peer_reviews.reviewerAttemptId === ann.attemptId,
    );
    expect(await ann.send(first.peer_reviews.id)).toMatchObject({ status: 'found' });
  });

  it('gives the work of nobody who left, and keeps what they said', async () => {
    const a = await seedPeers(t.db, org, 3, 1);
    await allHandIn(a.people);
    const [ann, ben, cem] = a.people;
    await ann.reviewNext();
    const reviewed = (await a.rows())[0].hand_ins.attemptId;
    await ann.take();
    const [other] = [ben, cem].filter(({ attemptId }) => attemptId !== reviewed);
    await a.remove(ann.userId);
    const author = reviewed === ben.attemptId ? ben : cem;
    expect(standing(await author.read())).toMatchObject({ got: 1, next: 'take' });
    await author.reviewNext();
    expect(await author.isDone()).toBe(true);
    // Nothing lacks a review now, and the last one still owes theirs: one more is asked of them.
    await other.reviewNext();
    expect(await other.isDone()).toBe(true);
    expect(await ann.take()).toEqual({ status: 'not_enrolled' });
  });

  it('hides the work of somebody whose access ended, until they are back', async () => {
    const a = await seedPeers(t.db, org, 2, 1);
    await allHandIn(a.people);
    const [ann, ben] = a.people;
    await ann.take();
    const endsAt = (days: number) =>
      t.db
        .update(schema.enrolments)
        .set({ endsAt: sql`now() + make_interval(days => ${days}::int)` })
        .where(eq(schema.enrolments.userId, ben.userId));
    await endsAt(-1);
    expect(standing(await ann.read())).toMatchObject({ next: 'no_work', toReview: null });
    await endsAt(1);
    expect(await nextOf(ann)).toBe('review');
  });

  it('keeps the review of somebody who is deleted, and asks for no other one', async () => {
    const a = await seedPeers(t.db, org, 3, 1);
    await allHandIn(a.people);
    const [ann, ben, cem] = a.people;
    await ann.reviewNext();
    const reviewed = (await a.rows())[0].hand_ins.attemptId;
    const other = reviewed === ben.attemptId ? cem : ben;
    await t.db.delete(schema.users).where(eq(schema.users.id, ann.userId));
    expect(await nextOf(other)).toBe('no_work');
  });

  it('is closed while it is hidden', async () => {
    const a = await seedPeers(t.db, org, 2, 1);
    await allHandIn(a.people);
    await setHidden(t.db, a.items[0]);
    expect(await a.people[0].take()).toEqual({ status: 'item_not_found' });
  });

  it('starts again with a renewal, and leaves earlier work alone', async () => {
    const a = await seedPeers(t.db, org, 2, 1);
    await giveCertificates(t.db, a);
    await allHandIn(a.people);
    const [ann, ben] = a.people;
    await ann.reviewNext();
    await ben.reviewNext();
    expect(await ann.isDone()).toBe(true);
    await expiresIn(t.db, a, 20);
    expect(await renew(t.db, a)).toMatchObject({ status: 'started' });
    expect(await ann.take()).toEqual({ status: 'superseded' });
    expect(await ann.read()).toMatchObject({ received: [{}], canHandIn: false });
    const again = { ...ann, attemptId: await ann.open() };
    expect(again.attemptId).not.toBe(ann.attemptId);
    // Her first round is not given to anybody now.
    expect(standing(await ben.read())).toMatchObject({ canGiveMore: false });
  });
});

describe('the score of a work that learners review', () => {
  const scoreOf = async (enrolmentId: string) =>
    (await listKeptResults(t.db, org, [enrolmentId])).map(({ handIn }) => handIn);

  it('is the average of the points in percent, until a trainer gives one', async () => {
    const a = await seedPeers(t.db, org, 3);
    await allHandIn(a.people);
    const [ann, ben, cem] = a.people;
    await ben.reviewNext(5);
    await ben.reviewNext(5);
    await cem.reviewNext(2);
    expect((await scoreOf(a.id)).map((one) => one?.score ?? null)).not.toContain(70);
    await cem.reviewNext(2);
    expect(await scoreOf(a.id)).toEqual([{ score: 70, decision: 'accept' }]);
    expect(await readCourseGrading(t.db, a)).toMatchObject({ hasScores: true });
    expect(await a.review(ann.handInId, { ...ACCEPT, score: 90 })).toMatchObject({
      status: 'saved',
    });
    expect(await scoreOf(a.id)).toEqual([{ score: 90, decision: 'accept' }]);
  });
});

describe('a trainer', () => {
  it('sees who reviewed, and finishes by hand what too few people reviewed', async () => {
    const a = await seedPeers(t.db, org, 2);
    await allHandIn(a.people);
    const [ann, ben] = a.people;
    await ben.reviewNext();
    expect(await a.list('waiting')).toEqual([ann.handInId, ben.handInId]);
    const found = await findHandIn(t.db, { ...a.of, handInId: ann.handInId });
    const peers = found && (await peersOf(t.db, a.of.scope, found));
    expect(peers?.reviews).toMatchObject([{ reviewer: { id: ben.userId }, takenAway: false }]);
    await a.review(ann.handInId, ACCEPT);
    expect([await nextOf(ann), await ann.isDone()]).toEqual(['done', true]);
  });

  it('decides alone once they asked for changes', async () => {
    const a = await seedPeers(t.db, org, 2, 1);
    await allHandIn(a.people);
    const [ann, ben] = a.people;
    await a.review(ann.handInId, REVISE);
    await ann.reviewNext();
    expect(await nextOf(ann)).toBe('trainer');
    expect(await nextOf(ben)).toBe('no_work');
    expect(await a.give(ann.handInId)).toEqual({ status: 'reviewed' });
  });

  it('takes a review away: it is hidden, counts for nobody, and the work waits again', async () => {
    const a = await seedPeers(t.db, org, 3, 1);
    await allHandIn(a.people);
    const [ann] = a.people;
    await ann.reviewNext(1);
    const [{ peer_reviews: review, hand_ins: work }] = await a.rows();
    expect(await a.list('reviewed')).toEqual([work.id]);
    expect(await a.takeAway(work.id, review.id)).toMatchObject({ status: 'saved' });
    expect(await a.list('reviewed')).toEqual([]);
    expect(standing(await ann.read())).toMatchObject({ given: 0, next: 'take' });
    const author = a.people.find(({ handInId }) => handInId === work.id) as Peer;
    expect(await author.read()).not.toHaveProperty('received');
    await ann.take();
    expect((await a.rows()).filter((row) => row.hand_ins.id === work.id)).toHaveLength(1);
    const said = await t.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.action, 'enrolment.peer_review_removed'));
    expect(said.at(-1)).toMatchObject({
      targetId: author.userId,
      details: { courseId: a.courseId },
    });
  });

  it('takes away one that is not sent, which then cannot be sent', async () => {
    const a = await seedPeers(t.db, org, 2, 1);
    await allHandIn(a.people);
    const [ann, ben] = a.people;
    const id = standing(await ann.take()).toReview?.id ?? '';
    await a.takeAway(ben.handInId, id);
    expect(await ann.send(id)).toEqual({ status: 'taken_away' });
    expect(await nextOf(ann)).toBe('no_work');
  });

  it('gives a work to one more person, until nobody is left, and never decides on their own', async () => {
    const a = await seedPeers(t.db, org, 3, 1);
    await allHandIn(a.people);
    const [ann] = a.people;
    await a.give(ann.handInId);
    await a.give(ann.handInId);
    const by = (await a.rows()).map(({ peer_reviews: { reviewerAttemptId } }) => reviewerAttemptId);
    expect(new Set(by)).toEqual(new Set(a.people.slice(1).map(({ attemptId }) => attemptId)));
    expect(await a.give(ann.handInId)).toEqual({ status: 'nobody' });
    const own = { ...a.trainer, id: ann.userId };
    const asked = { ...a.of, handInId: ann.handInId };
    expect(await giveToSomeone(t.db, own, asked)).toEqual({ status: 'own' });
  });

  it('tells who was asked by a trainer, once, and not whose work it is', async () => {
    const a = await seedPeers(t.db, org, 2, 1);
    await allHandIn(a.people);
    const [ann, ben] = a.people;
    await a.give(ann.handInId);
    await a.give(ann.handInId);
    const inbox = ({ userId: id }: Peer) =>
      myNotifications(t.db, { organisationId: org, id }, { limit: 9 });
    const told = await inbox(ben);
    expect(told).toMatchObject([
      { title: 'A work to review', opened: false, courseId: a.courseId },
    ]);
    expect(JSON.stringify(told)).not.toContain(ann.userId);
    expect(await inbox(ann)).toEqual([]);
    // It is not among the messages that admins sent.
    const kept = await t.db
      .select({ automatic: schema.notifications.automatic })
      .from(schema.notifications)
      .where(eq(schema.notifications.courseId, a.courseId));
    expect(kept).toEqual([{ automatic: true }]);
    // Work that they take themselves is in front of them already.
    await ann.take();
    expect(await inbox(ann)).toEqual([]);
  });
});

describe('a course with a pass grade', () => {
  /** Ann's work is accepted with one review of 1 point, and the other learner still has it. */
  const acceptedEarly = async (gradePassPercent: number) => {
    judgeByAverage();
    const a = await seedPeers(t.db, org, 3, 2);
    await t.db
      .update(schema.courses)
      .set({ gradesEnabled: true, gradePassPercent })
      .where(eq(schema.courses.id, a.courseId));
    await allHandIn(a.people);
    const [ann, ben, cem] = a.people;
    await a.give(ann.handInId);
    await a.give(ann.handInId);
    await ben.reviewNext(1);
    await a.review(ann.handInId, ACCEPT);
    expect([await ann.isDone(), await finishedAt(t.db, a.id)]).toEqual([true, null]);
    return { ...a, ann, cem };
  };

  it('is completed by a review that comes after the lesson was done', async () => {
    const a = await acceptedEarly(50);
    expect(await a.cem.reviewNext(5)).toMatchObject({
      events: [{ type: 'course_completed', userId: a.ann.userId }],
    });
    expect(await finishedAt(t.db, a.id)).not.toBeNull();
  });

  it('is completed when a trainer takes a low review away', async () => {
    const a = await acceptedEarly(70);
    await a.cem.reviewNext(5);
    expect(await finishedAt(t.db, a.id)).toBeNull();
    const low = (await a.rows()).find(({ peer_reviews: { answers } }) =>
      JSON.stringify(answers).includes('"points":1'),
    );
    const taken = await a.takeAway(a.ann.handInId, low?.peer_reviews.id ?? '');
    expect(taken).toMatchObject({ events: [{ type: 'course_completed', userId: a.ann.userId }] });
    expect(await finishedAt(t.db, a.id)).not.toBeNull();
  });

  it('lets a trainer correct the score once learners reviewed it, by hand and with a file', async () => {
    const a = await seedPeers(t.db, org, 2, 1);
    await allHandIn(a.people);
    const [ann, ben] = a.people;
    const of = { ...a.of, userId: ben.userId, lessonId: a.items[0] };
    const notYet = async () => {
      const [{ enrolmentId }] = await peopleInBook(t.db, a.of, [ben.userId]);
      const places = await placesOf(t.db, org, [enrolmentId]);
      const inFile = places.find(({ lessonId }) => lessonId === of.lessonId);
      return [(await findLessonToCorrect(t.db, of))?.notYet, inFile?.notYet];
    };
    expect(await notYet()).toEqual(['not_accepted', 'not_accepted']);
    await ann.reviewNext(4);
    expect(await notYet()).toEqual([null, null]);
    const correction = { score: 90, reason: 'Said aloud', seen: 0 };
    expect(await correctGrade(t.db, a.trainer, { ...of, ...correction })).toMatchObject({
      status: 'saved',
      changed: true,
    });
  });
});

describe('a change of the course', () => {
  it('keeps how work is reviewed once some was given out', async () => {
    const a = await seedPeers(t.db, org, 2, 1);
    const save = async (reviews: number) => {
      const now = await findCourseModules(t.db, org, a.courseId);
      const { title, ...content } = peerItem(reviews);
      const items = [{ id: a.items[0], title, description: null, content }];
      const modules = [{ id: a.module.id, title: 'Practice', items }];
      const to = { courseId: a.courseId, revision: now?.revision ?? 0, modules };
      return (await saveCourseModules(t.db, a.trainer, to)).status;
    };
    expect(await save(2)).toBe('saved');
    await allHandIn(a.people);
    expect(await save(1)).toBe('saved');
    await a.people[0].take();
    expect(await save(2)).toBe('reviews_begun');
    expect(await save(1)).toBe('saved');
  });
});
