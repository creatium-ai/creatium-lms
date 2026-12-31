import {
  CourseSurvey,
  MySurvey,
  SURVEY_GROUP,
  SurveyTexts,
  type SaveSurveyBody,
} from '@open-lms/contracts';
import { schema, SHOWN_TOGETHER } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
beforeAll(async () => {
  w = await openWorld();
});
afterAll(async () => {
  await w.close();
});

const BODY = {
  enabled: true,
  withNames: false,
  questions: [
    { kind: 'stars', text: 'How useful was it?', options: [] },
    { kind: 'text', text: 'What was missing?', options: [] },
  ],
} satisfies SaveSurveyBody;

async function asking(author: Actor, changes: Partial<SaveSurveyBody> = {}) {
  const id = await seedCourse(w.db, w.org);
  const res = await author.call('put', `/courses/${id}/survey`, { ...BODY, ...changes });
  expect(res.status).toBe(200);
  const [stars, text] = CourseSurvey.parse(res.body).questions;
  return { id, stars, text, texts: `/courses/${id}/survey/questions/${text.id}/texts` };
}
type Asking = Awaited<ReturnType<typeof asking>>;

async function answer({ id, stars, text }: Asking, withNames: boolean, given: number) {
  const learner = await w.actor();
  await w.db.insert(schema.enrolments).values({
    organisationId: w.org,
    userId: learner.id,
    courseId: id,
    completedAt: new Date(),
  });
  const path = `/me/courses/${id}/survey`;
  expect(MySurvey.parse((await learner.call('get', path)).body).survey).toMatchObject({
    withNames,
  });
  const res = await learner.call('post', path, {
    withNames,
    answers: [
      { questionId: stars.id, stars: given },
      { questionId: text.id, text: `Gave ${given}` },
    ],
  });
  expect([res.status, res.body]).toEqual([200, { survey: null }]);
  return learner;
}

describe('the survey after a course', () => {
  it('preserves anonymous feedback when an older editor rewords a question', async () => {
    const author = await w.actor(['author']);
    const colleague = await w.actor(['author']);
    const course = await asking(author, { withNames: true });
    const { id, stars, text } = course;
    const path = `/courses/${id}/survey`;
    const was = { enabled: true, withNames: true, questions: [stars, text] };
    const saved = await colleague.call('put', path, { ...was, withNames: false, was });
    expect(saved.status).toBe(200);
    await answer(course, false, 5);
    const waiting = async () =>
      (await w.db.select().from(schema.surveyAnswers)).find((row) => row.courseId === id)
        ?.waitingFor;
    const round = await waiting();
    expect(round).toEqual(expect.any(String));
    const stale = await author.call('put', path, {
      ...was,
      questions: [{ ...stars, text: 'Was it helpful?' }, text],
      was,
    });
    expect(stale.status).toBe(409);
    expect(CourseSurvey.parse((await author.call('get', path)).body)).toEqual(saved.body);
    expect(await waiting()).toBe(round);
  });

  it('keeps the created questions and options when a stale first save is retried', async () => {
    const author = await w.actor(['author']);
    const id = await seedCourse(w.db, w.org);
    const path = `/courses/${id}/survey`;
    const was = { enabled: false, withNames: false, questions: [] };
    const setup = {
      ...BODY,
      questions: [
        { kind: 'choice', text: 'Was it useful?', options: [{ text: 'Yes' }, { text: 'No' }] },
      ],
      was,
    };
    const first = await author.call('put', path, setup);
    expect(first.status).toBe(200);
    const replay = await author.call('put', path, setup);
    expect(replay.status).toBe(409);
    const colleague = await w.actor(['author']);
    expect((await colleague.call('put', path, setup)).status).toBe(409);
    expect((await author.call('get', path)).body).toEqual(first.body);
    const audits = await w.db.select().from(schema.auditEvents);
    expect(
      audits.filter((row) => row.targetId === id && row.action === 'course.survey_changed'),
    ).toHaveLength(1);
  });

  it('accepts an unchanged retry of an anonymous toggle with the same question IDs', async () => {
    const author = await w.actor(['author']);
    const { id, stars, text } = await asking(author, { withNames: true });
    const path = `/courses/${id}/survey`;
    const was = { enabled: true, withNames: true, questions: [stars, text] };
    const change = { ...was, withNames: false, was };
    const first = await author.call('put', path, change);
    expect(first.status).toBe(200);
    const replay = await author.call('put', path, change);
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    const audits = await w.db.select().from(schema.auditEvents);
    expect(
      audits.filter((row) => row.targetId === id && row.action === 'course.survey_changed'),
    ).toHaveLength(2);
  });

  it('starts a new group when an author revises a question', async () => {
    const author = await w.actor(['author']);
    const course = await asking(author);
    const path = '/courses/' + course.id + '/survey';
    await answer(course, false, 5);
    await answer(course, false, 4);
    const edited = { ...course.text, text: 'What would you change?' };
    const saved = await author.call('put', path, { ...BODY, questions: [course.stars, edited] });
    expect(saved.status).toBe(200);
    await answer(course, false, 3);
    expect(CourseSurvey.parse((await author.call('get', path)).body).answers).toBe(0);
    expect(SurveyTexts.parse((await author.call('get', course.texts)).body).items).toEqual([]);
    await answer(course, false, 2);
    await answer(course, false, 1);
    expect(CourseSurvey.parse((await author.call('get', path)).body).answers).toBe(3);
  });

  it('shows an author averages and texts once enough people answered', async () => {
    expect(SHOWN_TOGETHER).toBe(SURVEY_GROUP);
    const author = await w.actor(['author']);
    const course = await asking(author);
    const read = async () =>
      CourseSurvey.parse((await author.call('get', `/courses/${course.id}/survey`)).body);
    await answer(course, false, 5);
    await answer(course, false, 4);
    expect(await read()).toMatchObject({ answers: 0, results: [{ average: null }, {}] });
    await answer(course, false, 3);
    expect(await read()).toMatchObject({
      answers: 3,
      results: [
        { answered: 3, average: 4, counts: ['3', '4', '5'].map((value) => ({ value, count: 1 })) },
        { answered: 3, average: null, counts: [] },
      ],
    });

    const first = SurveyTexts.parse((await author.call('get', `${course.texts}?limit=2`)).body);
    const cursor = encodeURIComponent(first.nextCursor!);
    const rest = await author.call('get', `${course.texts}?limit=2&cursor=${cursor}`);
    const items = [...first.items, ...SurveyTexts.parse(rest.body).items];
    expect(items.sort((a, b) => a.text.localeCompare(b.text))).toEqual(
      ['Gave 3', 'Gave 4', 'Gave 5'].map((text) => ({ text })),
    );
  });

  it('names who answered only for someone who may read what people learned', async () => {
    const author = await w.actor(['author']);
    const admin = await w.actor(['admin']);
    const course = await asking(author, { withNames: true });
    const learner = await answer(course, true, 2);
    const asAuthor = SurveyTexts.parse((await author.call('get', course.texts)).body);
    const asAdmin = SurveyTexts.parse((await admin.call('get', course.texts)).body);
    expect(asAuthor.items).toEqual([{ text: 'Gave 2' }]);
    expect(asAdmin.items).toMatchObject([{ text: 'Gave 2', by: { id: learner.id } }]);
  });

  it('can be skipped, and says so when it is not what the learner was shown', async () => {
    const course = await asking(await w.actor(['author']));
    const learner = await w.actor();
    const path = `/me/courses/${course.id}/survey`;
    expect((await learner.call('get', path)).status).toBe(403);
    await w.db.insert(schema.enrolments).values({
      organisationId: w.org,
      userId: learner.id,
      courseId: course.id,
      completedAt: new Date(),
    });
    const told = { withNames: true, answers: [{ questionId: course.stars.id, stars: 1 }] };
    expect((await learner.call('post', path, told)).status).toBe(409);
    expect((await learner.call('post', `${path}/skip`)).status).toBe(200);
    expect((await learner.call('get', path)).body).toEqual({ survey: null });
  });

  it.each([
    ['no question', { questions: [] }],
    ['six questions', { questions: Array.from({ length: 6 }, () => BODY.questions[0]) }],
    ['a choice of one', { questions: [{ kind: 'choice', text: 'Q', options: [{ text: 'A' }] }] }],
    [
      'the same option twice',
      { questions: [{ kind: 'choice', text: 'Q', options: [{ text: 'A' }, { text: 'a' }] }] },
    ],
  ])('is not saved with %s', async (_what, changes) => {
    const author = await w.actor(['author']);
    const id = await seedCourse(w.db, w.org);
    const res = await author.call('put', `/courses/${id}/survey`, { ...BODY, ...changes });
    expect(res.status).toBe(400);
  });

  it('does not write what was answered, or who answered, to the log', async () => {
    const course = await asking(await w.actor(['author']));
    const before = w.logLines().length;
    await answer(course, false, 1);
    expect(JSON.stringify(w.logLines().slice(before))).not.toContain('Gave 1');
  });
});

it('keeps a stale learner answer out of a reworded question until the learner reviews it', async () => {
  const author = await w.actor(['author']);
  const { id, stars, text } = await asking(author, { withNames: true });
  const learner = await w.actor();
  await w.db.insert(schema.enrolments).values({
    organisationId: w.org,
    userId: learner.id,
    courseId: id,
    completedAt: new Date(),
  });
  const learnerPath = `/me/courses/${id}/survey`;
  const adminPath = `/courses/${id}/survey`;
  const read = async () => (await learner.call('get', learnerPath)).body.survey;
  const send = (review: unknown) =>
    learner.call('post', learnerPath, {
      withNames: true,
      answers: [{ questionId: stars.id, stars: 5 }],
      review,
    });
  const before = await read();
  expect(before.review).toMatch(/^[0-9a-f]{64}$/);
  expect((await read()).review).toBe(before.review);

  const revised = { ...stars, text: 'How difficult was it?' };
  expect(
    (await author.call('put', adminPath, { ...BODY, withNames: true, questions: [revised, text] }))
      .status,
  ).toBe(200);
  const after = await read();
  expect(after.review).not.toBe(before.review);
  expect(after.questions[0]).toEqual(revised);
  expect((await send('invalid')).status).toBe(400);
  expect((await send(before.review)).status).toBe(409);
  const answers = async () =>
    (await w.db.select().from(schema.surveyAnswers)).filter((row) => row.courseId === id);
  expect(await answers()).toEqual([]);
  expect(await read()).toEqual(after);
  expect((await send(after.review)).status).toBe(200);
  expect((await send(after.review)).status).toBe(200);
  expect(await answers()).toHaveLength(1);
});
