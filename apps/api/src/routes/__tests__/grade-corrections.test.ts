import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Gradebook,
  ItemLaunchResponse,
  LessonGrade,
  MyCourseGrades,
  type Role,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  ASSIGNMENT_ITEM,
  finishedAt,
  seedCourse,
  seedItem,
  seedModule,
} from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const EMPTY = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
const BETTER = { score: 85, reason: 'Marked again after a talk', seen: 0 };

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
});
afterAll(() => w.close());

/** Someone with these roles whose work was accepted, in a course that is passed with 70%. */
async function accepted(score: number | null = null, roles: Role[] = []) {
  const who = await w.actor(roles);
  const courseId = await seedCourse(w.db, w.org, EMPTY);
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const itemId = await seedItem(w.db, module, 0, ASSIGNMENT_ITEM);
  const learner = { organisationId: w.org, userId: who.id, courseId };
  const [{ id }] = await w.db.insert(schema.enrolments).values(learner).returning();
  const settings = { enabled: true, weights: [{ itemId, weight: 1 }], passPercent: 70 };
  const grading = { was: { enabled: false }, settings };
  await admin.call('put', `/courses/${courseId}/grade-settings`, grading);
  const launched = await who.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
  const { attemptId } = ItemLaunchResponse.parse(launched.body).attempt;
  const work = { id: randomUUID(), work: { format: 'text', text: 'I start with a story.' } };
  await who.call('post', `/me/attempts/${attemptId}/hand-ins`, work);
  const review = `/progress/courses/${courseId}/hand-ins/${work.id}/review`;
  expect((await admin.call('post', review, { decision: 'accept', score })).status).toBe(200);
  const book = `/progress/courses/${courseId}/gradebook`;
  const one = `${book}/${who.id}/lessons/${itemId}`;
  return {
    who,
    id,
    book,
    one,
    correct: (body: object = {}, by = admin) =>
      by.call('post', `${one}/corrections`, { ...BETTER, ...body }),
    mine: async () =>
      MyCourseGrades.parse((await who.call('get', `/me/courses/${courseId}/grades`)).body),
  };
}
const codeOf = ({ status, body }: { status: number; body: { error?: { code: string } } }) => [
  status,
  body.error?.code,
];

describe('correcting a score', () => {
  it('lets someone whose work was accepted without a score complete the course', async () => {
    const a = await accepted();
    expect(await a.mine()).toMatchObject({ completed: false, scores: [] });
    const res = await a.correct();
    expect(res.status).toBe(200);
    expect(LessonGrade.parse(res.body)).toEqual({
      reported: null,
      corrections: [
        {
          number: 1,
          score: 85,
          reason: BETTER.reason,
          correctedAt: expect.any(String),
          byName: null,
        },
      ],
    });
    expect(await finishedAt(w.db, a.id)).not.toBeNull();
    expect(w.logLines()).toContainEqual(expect.objectContaining({ msg: 'score corrected' }));
  });

  it('shows the learner the new score and that it was changed, and not why', async () => {
    const a = await accepted(40);
    await a.correct();
    const mine = await a.mine();
    expect(mine).toMatchObject({
      completed: true,
      scores: [{ scaled: 0.85, raw: 85, verdict: null, final: true, corrected: true }],
      grade: { status: 'graded', score: 0.85 },
    });
    expect(JSON.stringify(mine)).not.toContain(BETTER.reason);
  });

  it('counts in the gradebook and its file, and keeps what the trainer gave before', async () => {
    const a = await accepted(40);
    await a.correct();
    const book = Gradebook.parse((await admin.call('get', a.book)).body);
    expect(book.items[0]).toMatchObject({
      scores: [{ scaled: 0.85, corrected: true }],
      grade: { score: 0.85 },
    });
    const file = await admin.call('get', `${a.book}/export`);
    expect(file.text).toContain('85%, corrected');
    const one = LessonGrade.parse((await admin.call('get', a.one)).body);
    expect(one.reported).toMatchObject({ scaled: 0.4, final: true });
    expect(one.reported).not.toHaveProperty('corrected');
  });

  it('is refused when someone else corrected it since', async () => {
    const a = await accepted();
    await a.correct();
    expect(codeOf(await a.correct({ score: 50 }))).toEqual([409, 'conflict']);
    expect((await a.correct({ score: null, seen: 1 })).status).toBe(200);
    expect(await a.mine()).toMatchObject({ scores: [], completed: true });
  });

  it.each([
    ['a score above 100', { score: 101 }],
    ['no reason', { reason: '' }],
    ['a reason nobody can see', { reason: '\u200b' }],
  ])('is refused with %s', async (_what, wrong) => {
    const a = await accepted();
    expect(codeOf(await a.correct(wrong))).toEqual([400, 'validation_failed']);
  });
});

describe('who may correct a score', () => {
  it('not an auditor, who reads it', async () => {
    const a = await accepted();
    const auditor = await w.actor(['auditor']);
    const read = await auditor.call('get', a.one);
    expect(LessonGrade.parse(read.body)).toMatchObject({ notCorrectable: 'read_only' });
    expect(codeOf(await a.correct({}, auditor))).toEqual([403, 'forbidden']);
  });

  it('not the person whose score it is, whatever their role', async () => {
    const a = await accepted(null, ['admin']);
    const read = await a.who.call('get', a.one);
    expect(LessonGrade.parse(read.body)).toMatchObject({ notCorrectable: 'own' });
    expect(codeOf(await a.correct({}, a.who))).toEqual([403, 'forbidden']);
  });

  it('not a learner, and nobody from another company', async () => {
    const a = await accepted();
    expect(codeOf(await a.correct({}, await w.actor()))).toEqual([403, 'forbidden']);
    const stranger = await w.actor(['admin'], w.otherOrg);
    expect(codeOf(await a.correct({}, stranger))).toEqual([404, 'not_found']);
    expect(codeOf(await stranger.call('get', a.one))).toEqual([404, 'not_found']);
  });
});
