import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENDED, setEnd } from '../../../__tests__/access-end.js';
import { finishedAt, hideItem, setOpening } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { seedQuestion } from '../../../__tests__/question-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { setPublished } from '../../authoring.js';
import { removeEnrolment } from '../../enrolments.js';
import { confirmCompletion } from '../../progress.js';
import { listKeptResults } from '../../scores.js';
import { seedQuestionLesson } from './question-lesson-seeds.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const { questions, questionTries } = schema;
const rowsOf = (attemptId: string) =>
  t.db.select().from(questionTries).where(eq(questionTries.attemptId, attemptId));
const change = (id: string, values: Partial<typeof questions.$inferInsert>) =>
  t.db.update(questions).set(values).where(eq(questions.id, id));

describe('a try', () => {
  it('asks the chosen questions in their order, and runs until the last one', async () => {
    const q = await seedQuestionLesson(t.db, org);
    expect(await q.read()).toMatchObject({ status: 'found', tries: [], canBegin: true });
    const { id, questions: asked } = await q.begun();
    expect(asked.map((one) => one.id)).toEqual([q.second, q.first]);

    expect(await q.answer(id, 1)).toMatchObject({ status: 'answered', canBegin: false });
    expect(await finishedAt(t.db, q.id)).toBeNull();
    expect(await q.answer(id, 2)).toMatchObject({
      status: 'answered',
      tries: [{ score: 100, passed: true }],
      canBegin: false,
    });
    expect(await finishedAt(t.db, q.id)).not.toBeNull();
    expect(await q.begin()).toEqual({ status: 'no_try' });
  });

  it('goes on when it is begun again', async () => {
    const q = await seedQuestionLesson(t.db, org);
    const { id } = await q.begun();
    await q.answer(id, 1);
    expect(await q.begun()).toMatchObject({ id, answers: [{ right: true }] });
    expect(await rowsOf(q.attemptId)).toHaveLength(1);
  });

  it('keeps an answer once, and no other one in its place', async () => {
    const q = await seedQuestionLesson(t.db, org);
    const { id } = await q.begun();
    expect(await q.answer(id, 2)).toEqual({ status: 'not_next' });
    await q.answer(id, 1, false);
    expect(await q.answer(id, 1, false)).toMatchObject({ status: 'answered' });
    expect(await q.answer(id, 1, true)).toEqual({ status: 'not_next' });
    expect(await q.answer(id, 3)).toEqual({ status: 'not_found' });
    expect(await rowsOf(q.attemptId)).toMatchObject([{ answers: [{ right: false }] }]);
  });

  it('can be taken again until the tries are used up', async () => {
    const q = await seedQuestionLesson(t.db, org, { tries: 2 });
    expect(await q.finish(true, false)).toMatchObject({
      tries: [{ score: 50, passed: false }],
      canBegin: true,
    });
    await q.finish(false, false);
    expect(await q.read()).toMatchObject({
      tries: [{ number: 2 }, { number: 1 }],
      canBegin: false,
    });
    expect(await q.begin()).toEqual({ status: 'no_try' });
    expect(await finishedAt(t.db, q.id)).toBeNull();
  });

  it('passes with as much as the lesson asks for', async () => {
    const q = await seedQuestionLesson(t.db, org, { passPercent: 50 });
    expect(await q.finish(false, true)).toMatchObject({ tries: [{ score: 50, passed: true }] });
    expect(await finishedAt(t.db, q.id)).not.toBeNull();
  });

  it('keeps the words a question had, also when it is changed or archived since', async () => {
    const q = await seedQuestionLesson(t.db, org);
    const { id } = await q.begun();
    await change(q.second, { text: 'New words', archivedAt: new Date() });
    await q.answer(id, 1);
    await q.answer(id, 2, false);
    expect(await q.read()).toMatchObject({ tries: [{ questions: [{ text: 'And then?' }, {}] }] });
    // The next one has the new words.
    expect(await q.begun()).toMatchObject({ number: 2, questions: [{ text: 'New words' }, {}] });
  });
});

describe('questions of a category', () => {
  it('are drawn from those that are offered there, and only of this company', async () => {
    const company = await seedOrganisation(t.db);
    const category = 'Price';
    const [one, two] = [
      await seedQuestion(t.db, company, { category }),
      await seedQuestion(t.db, company, { category: 'PRICE' }),
    ];
    await seedQuestion(t.db, company, { category, archivedAt: new Date() });
    await seedQuestion(t.db, org, { category });
    const set = { questionIds: [], category, count: 5 };
    const q = await seedQuestionLesson(t.db, company, set);
    const { questions: asked } = await q.begun();
    expect(asked.map(({ id }) => id).sort()).toEqual([one, two].sort());
  });

  it('are as many as the lesson asks for', async () => {
    const q = await seedQuestionLesson(t.db, org, {
      questionIds: [],
      category: 'safety',
      count: 1,
    });
    expect((await q.begun()).questions).toHaveLength(1);
  });

  it('can be gone, and then no try begins', async () => {
    const set = { questionIds: [], category: 'Nobody has this', count: 1 };
    const q = await seedQuestionLesson(t.db, org, set);
    expect(await q.begin()).toEqual({ status: 'nothing_to_ask' });
    expect(await rowsOf(q.attemptId)).toEqual([]);
  });
});

describe('the tries of somebody', () => {
  it('are nobody else’s: not of a colleague, and not of another company', async () => {
    const q = await seedQuestionLesson(t.db, org);
    const other = await seedQuestionLesson(t.db, org);
    const { id } = await q.begun();
    const elsewhere = { organisationId: await seedOrganisation(t.db) };
    for (const owner of [{ userId: other.userId }, elsewhere]) {
      expect(await q.read(owner)).toEqual({ status: 'not_found' });
      expect(await q.begin(owner)).toEqual({ status: 'not_found' });
      expect(await q.answer(id, 1, true, owner)).toEqual({ status: 'not_found' });
    }
    expect(await other.answer(id, 1)).toEqual({ status: 'not_found' });
    expect(await rowsOf(q.attemptId)).toMatchObject([{ answers: [] }]);
  });

  it('are not finished by the learner’s own word', async () => {
    const q = await seedQuestionLesson(t.db, org);
    expect(await confirmCompletion(t.db, q.mine)).toEqual({ status: 'wrong_rule' });
  });

  it('wait when the lesson opens later than it did, and nothing is lost', async () => {
    const q = await seedQuestionLesson(t.db, org);
    const { id } = await q.begun();
    await q.answer(id, 1);
    await setOpening(t.db, q.items[0], { opensAfterDays: 1 });
    const closed = { status: 'opens_after' };
    expect([await q.read(), await q.begin(), await q.answer(id, 2)]).toEqual([
      ...[closed, closed, closed],
    ]);
    expect(await finishedAt(t.db, q.id)).toBeNull();
    await setOpening(t.db, q.items[0]);
    expect(await q.answer(id, 2)).toMatchObject({ tries: [{ score: 100, passed: true }] });
  });

  it('stay finished, and there to read, when the lesson opens later than it did', async () => {
    const q = await seedQuestionLesson(t.db, org);
    await q.finish(true, true);
    await setOpening(t.db, q.items[0], { opensAfterDays: 1 });
    expect(await q.read()).toMatchObject({ status: 'found', tries: [{ passed: true }] });
    expect(await q.begin()).toEqual({ status: 'no_try' });
    expect(await finishedAt(t.db, q.id)).not.toBeNull();
  });

  type Seeded = Awaited<ReturnType<typeof seedQuestionLesson>>;
  const CLOSED: [string, (q: Seeded) => Promise<unknown>, string][] = [
    [
      'they were taken out',
      (q) => removeEnrolment(t.db, { organisationId: org, courseId: q.courseId, userId: q.userId }),
      'not_enrolled',
    ],
    ['their access ended', (q) => setEnd(t.db, q, ENDED), 'access_ended'],
    [
      'it is not published',
      (q) => setPublished(t.db, unnamed(org), q.courseId, false),
      'not_published',
    ],
    ['the lesson is gone', (q) => hideItem(t.db, q.items[0]), 'item_not_found'],
  ];

  it.each(CLOSED)('are not read or added to once %s', async (_when, close, status) => {
    const q = await seedQuestionLesson(t.db, org);
    const { id } = await q.begun();
    await close(q);
    expect(await q.read()).toEqual({ status });
    expect(await q.begin()).toEqual({ status });
    expect(await q.answer(id, 1)).toEqual({ status });
    // Closed, not lost.
    expect(await rowsOf(q.attemptId)).toHaveLength(1);
  });
});

describe('the score of the lesson', () => {
  const kept = (enrolmentId: string) => listKeptResults(t.db, org, [enrolmentId]);

  it('is that of the best try, and says when no try is left', async () => {
    const q = await seedQuestionLesson(t.db, org, { tries: 2 });
    await q.begun();
    expect(await kept(q.id)).toEqual([]);
    await q.finish(true, false);
    expect(await kept(q.id)).toMatchObject([
      { questions: { score: 50, passed: false }, outOfTries: false, completedAt: null },
    ]);
    await q.finish(false, false);
    expect(await kept(q.id)).toMatchObject([{ questions: { score: 50 }, outOfTries: true }]);
  });

  it('is the one that passed, also when the lesson asked for more before', async () => {
    const q = await seedQuestionLesson(t.db, org);
    await q.finish(true, true);
    expect(await kept(q.id)).toMatchObject([{ questions: { score: 100, passed: true } }]);
  });
});
