import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt, setHidden, setModuleHidden } from '../../../__tests__/course-item-seeds.js';
import { stored, unnamed } from '../../../__tests__/course-seeds.js';
import {
  awardsOf,
  dayIn,
  expiresIn,
  giveCertificates,
  renew,
} from '../../../__tests__/renewal-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { markComplete, takeBackMark } from '../../completion-mark.js';
import { readCourseGrading } from '../../course-grades.js';
import { listKeptResults } from '../../scores.js';
import { countAssignments, findHandIn, myHandIns } from '../index.js';
import { ACCEPT, REVISE, seedAssignment } from './assignment-seeds.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

type Seeded = Awaited<ReturnType<typeof seedAssignment>>;

const marksOf = async ({ id }: Pick<Seeded, 'id'>) =>
  (await listKeptResults(t.db, org, [id])).map(({ item, handIn }) => [item?.id, handIn?.score]);
const score = (points: number) => ({ ...ACCEPT, score: points });

describe('an assignment that is hidden', () => {
  it.each([
    ['itself', (a: Seeded) => setHidden(t.db, a.items[0])],
    ['with its module', (a: Seeded) => setModuleHidden(t.db, a.module.id)],
  ])(
    '%s is closed to the learner, and its work is still there for the trainer',
    async (_w, hide) => {
      const a = await seedAssignment(t.db, org);
      const id = await a.handedIn();
      await hide(a);
      expect(await a.read()).toEqual({ status: 'item_not_found' });
      expect(await a.handIn('More')).toEqual({ status: 'item_not_found' });
      expect((await a.list()).items).toMatchObject([{ handIn: { id }, earlierRound: false }]);
      expect(await countAssignments(t.db, a.of)).toBe(1);
      expect(await a.review(id)).toMatchObject({ status: 'saved' });
    },
  );
});

/** A required assignment that was accepted and an optional one that waits, then a renewal. */
async function renewed() {
  const a = await seedAssignment(t.db, org, ['Extra task']);
  const isExtra = eq(schema.courseItems.id, a.items[1]);
  await t.db.update(schema.courseItems).set({ optional: true }).where(isExtra);
  await giveCertificates(t.db, a);
  const waiting = randomUUID();
  const extraAttempt = await a.attemptOf(a.items[1]);
  await a.handIn('Extra work', waiting, { attemptId: extraAttempt });
  const accepted = await a.handedIn('First round');
  await a.review(accepted, score(70));
  await expiresIn(t.db, a, 20);
  expect(await renew(t.db, a)).toMatchObject({ status: 'started' });
  return { a, waiting, accepted, extraAttempt };
}

describe('work from before a renewal', () => {
  it('stays readable for both, marked as from the earlier round', async () => {
    const { a, waiting, accepted } = await renewed();
    expect((await a.list('reviewed')).items).toMatchObject([
      { handIn: { id: accepted }, earlierRound: true },
    ]);
    expect((await a.list()).items).toMatchObject([{ handIn: { id: waiting }, earlierRound: true }]);
    expect(await findHandIn(t.db, { ...a.of, handInId: accepted })).toMatchObject({
      earlierRound: true,
      versions: [{ body: 'First round' }],
    });

    const again = { ...a.mine, attemptId: await a.attemptOf(a.items[0]) };
    expect(await myHandIns(t.db, again)).toMatchObject({
      canHandIn: true,
      versions: [{ id: accepted, earlierRound: true }],
    });
    const next = randomUUID();
    expect(await a.handIn('Second round', next, again)).toMatchObject({
      status: 'handed_in_now',
      canHandIn: false,
      versions: [
        { id: next, number: 1, earlierRound: false },
        { id: accepted, number: 1, earlierRound: true },
      ],
    });
  });

  it('takes no new version, and a press that was lost is still said to have landed', async () => {
    const { a, waiting, extraAttempt } = await renewed();
    await a.review(waiting, REVISE);
    const before = { attemptId: extraAttempt };
    expect(await a.handIn('More', randomUUID(), before)).toEqual({ status: 'handed_in' });
    expect(await a.handIn('Extra work', waiting, before)).toMatchObject({
      status: 'handed_in_now',
      canHandIn: false,
    });
  });

  it('can still be reviewed, which completes and scores nothing in the new round', async () => {
    const { a, waiting } = await renewed();
    const attemptId = await a.attemptOf(a.items[1]);
    expect(await a.review(waiting, score(95))).toMatchObject({ status: 'saved', events: [] });
    expect((await stored.attempt(t.db, attemptId)).completedAt).toBeNull();
    expect(await awardsOf(t.db, a)).toHaveLength(1);
    expect(await marksOf(a)).toEqual([
      [a.items[0], 70],
      [a.items[1], 95],
    ]);

    const now = randomUUID();
    await a.handIn('Again', now, { attemptId });
    await a.review(now, score(50));
    // The newest round comes first, and the first final score is the one that counts.
    expect(await marksOf(a)).toEqual([
      [a.items[0], 70],
      [a.items[1], 50],
      [a.items[1], 95],
    ]);
  });
});

describe('the score of an assignment', () => {
  it('is that of the newest answer, and there is none where the trainer gave none', async () => {
    const a = await seedAssignment(t.db, org);
    const hasScores = async () => (await readCourseGrading(t.db, a))?.hasScores;
    const first = await a.handedIn();
    expect([await marksOf(a), await hasScores()]).toEqual([[], false]);
    await a.review(first, REVISE);
    const second = await a.handedIn('Second');
    expect([await marksOf(a), await hasScores()]).toEqual([[[a.items[0], 40]], true]);
    await a.review(second);
    expect([await marksOf(a), await hasScores()]).toEqual([[], false]);
  });

  it('has a place in the course grade', async () => {
    const a = await seedAssignment(t.db, org);
    expect((await readCourseGrading(t.db, a))?.lessons).toMatchObject([{ id: a.items[0] }]);
  });
});

describe('a course that was marked as completed by hand', () => {
  const marked = async () => {
    const a = await seedAssignment(t.db, org);
    const id = await a.handedIn();
    const mark = { courseId: a.courseId, userId: a.userId, day: dayIn(-3), reason: 'In class' };
    expect(await markComplete(t.db, unnamed(org), mark)).toMatchObject({ status: 'marked' });
    return { a, id };
  };

  it('stays completed on that day whatever a review says, and has its score', async () => {
    const { a, id } = await marked();
    const before = await finishedAt(t.db, a.id);
    expect(before).toEqual(expect.any(Date));
    await a.review(id, REVISE);
    expect(await finishedAt(t.db, a.id)).toEqual(before);
    await a.review(await a.handedIn('Second'), score(80));
    expect(await finishedAt(t.db, a.id)).toEqual(before);
    expect(await marksOf(a)).toEqual([[a.items[0], 80]]);
  });

  it('goes back to what the review says once the mark is undone', async () => {
    const [open, done] = [await marked(), await marked()];
    await open.a.review(open.id, REVISE);
    await done.a.review(done.id, score(80));
    for (const { a } of [open, done]) {
      expect(await takeBackMark(t.db, unnamed(org), a)).toMatchObject({ status: 'taken_back' });
    }
    expect(await finishedAt(t.db, open.a.id)).toBeNull();
    expect(await marksOf(open.a)).toEqual([[open.a.items[0], 40]]);
    expect(await finishedAt(t.db, done.a.id)).toEqual(expect.any(Date));
    expect(await marksOf(done.a)).toEqual([[done.a.items[0], 80]]);
  });
});
