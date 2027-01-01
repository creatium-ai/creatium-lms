import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  AnswerQuestionResponse,
  ErrorBody,
  Gradebook,
  ItemLaunchResponse,
  MyOutline,
  MyQuestions,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  questionsItem,
  RIGHT_OPTION,
  seedCourse,
  seedItem,
  seedModule,
  seedQuestion,
  WRONG_OPTION,
} from '@open-lms/db/testing';
import { openWorld, type World } from '../../__tests__/world.js';

const EMPTY = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
const RIGHT = { optionIds: [RIGHT_OPTION] };
const WRONG = { optionIds: [WRONG_OPTION] };

let w: World;

beforeAll(async () => {
  w = await openWorld();
});
afterAll(async () => {
  await w.close();
});

const codeOf = (res: { status: number; body: unknown }) => [
  res.status,
  ErrorBody.parse(res.body).error.code,
];

type Settings = Parameters<typeof questionsItem>[0];

/** Someone who opened a lesson of two questions, and what they can send. */
async function opened(settings: Settings = {}) {
  const who = await w.actor();
  const courseId = await seedCourse(w.db, w.org, EMPTY);
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const questionIds = [
    await seedQuestion(w.db, w.org),
    await seedQuestion(w.db, w.org, {
      kind: 'text',
      text: 'What do we call it?',
      options: [],
      accepted: ['Cold call'],
      explanation: null,
    }),
  ];
  const itemId = await seedItem(w.db, module, 0, questionsItem({ questionIds, ...settings }));
  const learner = { organisationId: w.org, userId: who.id, courseId };
  await w.db.insert(schema.enrolments).values(learner);
  const launched = await who.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
  const { attempt } = ItemLaunchResponse.parse(launched.body);
  const mine = `/me/attempts/${attempt.attemptId}/question-tries`;
  const begin = async () => MyQuestions.parse((await who.call('post', mine)).body);
  const send = async (place: number, answer: object) => {
    const { running } = MyQuestions.parse((await who.call('get', mine)).body);
    return who.call('post', `${mine}/${running?.tryId}/answers`, { place, answer });
  };
  const answer = async (place: number, given: object) =>
    AnswerQuestionResponse.parse((await send(place, given)).body);
  return { who, courseId, mine, attemptId: attempt.attemptId, launched, begin, send, answer };
}

describe('the questions of a lesson', () => {
  it('come one at a time, and the last one finishes the course', async () => {
    const { who, courseId, mine, begin, answer } = await opened();
    const before = MyQuestions.parse((await who.call('get', mine)).body);
    expect(before).toMatchObject({ count: 2, triesUsed: 0, running: null, canBegin: true });
    expect(await begin()).toMatchObject({
      running: { place: 1, total: 2, question: { kind: 'single', text: 'Who do you call first?' } },
    });
    expect(await answer(1, RIGHT)).toMatchObject({
      shown: { right: true, rightOptionIds: [RIGHT_OPTION] },
      running: { place: 2, question: { kind: 'text', options: [] } },
    });
    expect(await answer(2, { text: ' cold call ' })).toMatchObject({
      shown: { right: true, accepted: ['Cold call'] },
      running: null,
      last: { score: 100, right: 2, total: 2, passed: true },
      canBegin: false,
    });
    const outline = await who.call('get', `/me/courses/${courseId}/outline`);
    expect(MyOutline.parse(outline.body)).toMatchObject({ state: 'completed' });
  });

  it('never bring what is right before they are answered', async () => {
    const { who, courseId, mine, launched, send } = await opened();
    const answers = [
      launched,
      await who.call('get', `/me/courses/${courseId}/outline`),
      await who.call('post', mine),
      await who.call('get', mine),
    ];
    for (const { status, body } of answers) {
      expect(status).toBe(200);
      const text = JSON.stringify(body);
      expect(text).not.toContain('"right"');
      expect(text).not.toContain('accepted');
      expect(text).not.toContain('The site lead knows');
    }
    // The answer to the first one says nothing of the second.
    expect(JSON.stringify((await send(1, WRONG)).body)).not.toContain('Cold call');
  });

  it('say nothing of what is right where the lesson does not show it', async () => {
    const { begin, answer } = await opened({ showAnswers: false });
    await begin();
    expect(await answer(1, WRONG)).toMatchObject({ shown: null, running: { place: 2 } });
  });

  it('can be tried again after a try that was not enough, as often as the lesson gives', async () => {
    const { who, mine, begin, answer } = await opened({ tries: 2 });
    for (const canBegin of [true, false]) {
      await begin();
      await answer(1, RIGHT);
      const last = await answer(2, { text: 'Something else' });
      expect(last).toMatchObject({ last: { score: 50, passed: false }, canBegin });
    }
    expect(codeOf(await who.call('post', mine))).toEqual([409, 'conflict']);
  });

  it('are answered in their order, and once', async () => {
    const { begin, send } = await opened();
    await begin();
    expect(codeOf(await send(2, { text: 'Cold call' }))).toEqual([409, 'conflict']);
    expect((await send(1, WRONG)).status).toBe(200);
    expect((await send(1, WRONG)).status).toBe(200);
    expect(codeOf(await send(1, RIGHT))).toEqual([409, 'conflict']);
  });

  it.each([
    ['an option that is not there', { optionIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'] }],
    ['words where an option is asked', { text: 'The site lead' }],
    ['nothing', { optionIds: [] }],
  ])('refuse %s, and stay open', async (_what, answer) => {
    const { begin, send } = await opened();
    await begin();
    expect(codeOf(await send(1, answer))).toEqual([400, 'validation_failed']);
    expect((await send(1, RIGHT)).status).toBe(200);
  });

  it('say that the lesson is not open yet when its author moved the day', async () => {
    const { who, courseId, mine, begin, send } = await opened();
    await begin();
    const { courseItems } = schema;
    const move = (opensAfterDays: number | null) =>
      w.db.update(courseItems).set({ opensAfterDays }).where(eq(courseItems.courseId, courseId));
    const { running } = MyQuestions.parse((await who.call('get', mine)).body);
    await move(1);
    const answers = `${mine}/${running?.tryId}/answers`;
    for (const res of [
      await who.call('get', mine),
      await who.call('post', mine),
      await who.call('post', answers, { place: 1, answer: RIGHT }),
    ]) {
      expect(codeOf(res)).toEqual([409, 'opens_after']);
    }
    await move(null);
    expect((await send(1, RIGHT)).status).toBe(200);
  });

  it('are nobody else’s, and cannot be marked as done by the learner', async () => {
    const { who, mine, attemptId, begin } = await opened();
    const { running } = await begin();
    const other = await w.actor();
    const sent = { place: 1, answer: RIGHT };
    expect(codeOf(await other.call('get', mine))).toEqual([404, 'not_found']);
    expect(codeOf(await other.call('post', mine))).toEqual([404, 'not_found']);
    const theirs = await other.call('post', `${mine}/${running?.tryId}/answers`, sent);
    expect(codeOf(theirs)).toEqual([404, 'not_found']);
    const done = await who.call('post', `/me/attempts/${attemptId}/complete`);
    expect(codeOf(done)).toEqual([409, 'conflict']);
  });
});

it('the score is that of a lesson in the gradebook', async () => {
  const { courseId, begin, answer } = await opened({ tries: 2 });
  const trainer = await w.actor(['manager']);
  const inGradebook = async () => {
    const { body } = await trainer.call('get', `/progress/courses/${courseId}/gradebook`);
    return Gradebook.parse(body).items[0].scores;
  };
  await begin();
  await answer(1, RIGHT);
  expect(await inGradebook()).toEqual([]);
  await answer(2, { text: 'Something else' });
  expect(await inGradebook()).toMatchObject([
    { scaled: 0.5, raw: 50, verdict: 'failed', final: false },
  ]);
  await begin();
  await answer(1, RIGHT);
  await answer(2, { text: 'Cold call' });
  expect(await inGradebook()).toMatchObject([
    { scaled: 1, raw: 100, verdict: 'passed', final: true },
  ]);
});
