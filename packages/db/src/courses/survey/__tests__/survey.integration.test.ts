import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment, unnamed } from '../../../__tests__/course-seeds.js';
import {
  openTestDb,
  type OpenTestDb,
  seedOrganisation,
  seedPerson,
} from '../../../__tests__/test-db.js';
import { readMovedPage } from '../../../move/read.js';
import * as schema from '../../../schema.js';
import { copyCourse } from '../../copy/index.js';
import {
  findMySurvey,
  findSurvey,
  finishMySurvey,
  listSurveyAnswersOf,
  listSurveyTexts,
  saveSurvey,
  SHOWN_TOGETHER,
  type SurveyWanted,
  tallySurvey,
} from '../index.js';

const { auditEvents, enrolments, surveyAnswers, surveyAsked, users } = schema;
const STARS = { kind: 'stars', text: 'How useful was it?', options: [] } as const;
const TEXT = { kind: 'text', text: 'What was missing?', options: [] } as const;
const CHOICE = {
  kind: 'choice',
  text: 'How was the length?',
  options: [{ text: 'Too long' }, { text: 'Right' }],
} as const;

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const wanted = (changes: Partial<SurveyWanted> = {}): SurveyWanted => ({
  enabled: true,
  withNames: false,
  questions: [
    { ...STARS, options: [] },
    { ...CHOICE, options: [...CHOICE.options] },
    { ...TEXT, options: [] },
  ],
  ...changes,
});
const settingsOf = async (courseId: string) =>
  (await findSurvey(t.db, { organisationId: org, courseId }))!;

async function asking(changes: Partial<SurveyWanted> = {}) {
  const courseId = await seedCourse(t.db, org);
  expect(await saveSurvey(t.db, unnamed(org), courseId, wanted(changes))).toBe('saved');
  const [stars, choice, text] = (await settingsOf(courseId)).questions;
  return { courseId, stars, choice, text };
}

/** Someone who finished the course. */
async function finisher(courseId: string, completedAt: Date | null = new Date()) {
  const userId = await seedPerson(t.db, org, { status: 'active' });
  await t.db.insert(enrolments).values({ organisationId: org, userId, courseId, completedAt });
  return { organisationId: org, userId, courseId };
}

type Asking = Awaited<ReturnType<typeof asking>>;
const sent = ({ stars, text }: Asking, words: string, withNames = false) => ({
  withNames,
  answers: [
    { questionId: stars.id, stars: 4 },
    { questionId: text.id, text: words },
  ],
});
const textsOf = async ({ courseId, text }: Asking, limit = 25) =>
  (await listSurveyTexts(t.db, { organisationId: org, courseId, questionId: text.id, limit }))
    .items;

describe('what a course asks', () => {
  it('asks nothing until it is set up, and records what changed', async () => {
    const courseId = await seedCourse(t.db, org);
    expect(await settingsOf(courseId)).toEqual({ enabled: false, withNames: false, questions: [] });
    await saveSurvey(t.db, unnamed(org), courseId, wanted());
    const before = await settingsOf(courseId);
    expect(before.questions.map(({ text }) => text)).toEqual(
      [STARS, CHOICE, TEXT].map((q) => q.text),
    );

    // The same again records nothing, though the database keeps keys in an order of its own.
    await saveSurvey(t.db, unnamed(org), courseId, before);
    await saveSurvey(t.db, unnamed(org), courseId, { ...before, withNames: true });
    const records = await t.db
      .select({ details: auditEvents.details })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.targetId, courseId), eq(auditEvents.action, 'course.survey_changed')),
      )
      .orderBy(auditEvents.createdAt);
    expect(records.map(({ details }) => details)).toEqual([
      { changed: ['enabled', 'questions'] },
      { changed: ['withNames'] },
    ]);
  });

  it('keeps the id of a question that is reworded, and refuses another kind for it', async () => {
    const { courseId, stars } = await asking();
    const save = (question: SurveyWanted['questions'][number]) =>
      saveSurvey(t.db, unnamed(org), courseId, wanted({ questions: [question] }));
    expect(await save({ ...stars, text: 'How good was it?' })).toBe('saved');
    expect((await settingsOf(courseId)).questions).toEqual([
      { ...stars, text: 'How good was it?' },
    ]);
    expect(await save({ ...stars, kind: 'text' })).toBe('changed');
    expect(await save({ ...stars, id: randomUUID() })).toBe('changed');
  });

  it('is not found for a course of another company', async () => {
    const { courseId } = await asking();
    const other = await seedOrganisation(t.db);
    expect(await saveSurvey(t.db, unnamed(other), courseId, wanted())).toBe('not_found');
    expect(await findSurvey(t.db, { organisationId: other, courseId })).toBeUndefined();
  });

  it('goes to a copy of the course, without any answer', async () => {
    const course = await asking({ withNames: true });
    await finishMySurvey(
      t.db,
      await finisher(course.courseId),
      sent(course, 'More examples', true),
    );
    const result = await copyCourse(t.db, unnamed(org), course.courseId);
    if (!result || result === 'copy_deleted') {
      throw new Error('Expected a new copy of the course');
    }
    expect(result.isNew).toBe(true);
    const copy = result.course;
    expect(await settingsOf(copy.id)).toEqual(await settingsOf(course.courseId));
    expect(await tallySurvey(t.db, { organisationId: org, courseId: copy.id })).toEqual({
      answers: 0,
      tallies: [],
    });
  });
});

describe('the survey of a learner', () => {
  it('is there once the course is finished, and once only', async () => {
    const course = await asking();
    const early = await finisher(course.courseId, null);
    expect(await findMySurvey(t.db, early)).toEqual({ status: 'found', survey: null });
    expect(await finishMySurvey(t.db, early, sent(course, 'Early'))).toBe('closed');

    const one = await finisher(course.courseId);
    expect(await findMySurvey(t.db, one)).toMatchObject({ survey: { withNames: false } });
    expect(await finishMySurvey(t.db, one)).toBe('done');
    expect(await findMySurvey(t.db, one)).toEqual({ status: 'found', survey: null });
    // A late answer after skipping is not kept, and is no error for whoever pressed twice.
    expect(await finishMySurvey(t.db, one, sent(course, 'Late'))).toBe('done');
    expect(await t.db.$count(surveyAnswers, eq(surveyAnswers.courseId, course.courseId))).toBe(0);
  });

  it('cannot be read, skipped or answered after access ends', async () => {
    const course = await asking();
    const one = await finisher(course.courseId);
    expect(await findMySurvey(t.db, one)).toMatchObject({ survey: { withNames: false } });
    await t.db
      .update(enrolments)
      .set({ endsAt: new Date(Date.now() - 60000) })
      .where(eq(enrolments.userId, one.userId));
    expect(await findMySurvey(t.db, one)).toEqual({ status: 'not_enrolled' });
    expect(await finishMySurvey(t.db, one)).toBe('not_enrolled');
    expect(await finishMySurvey(t.db, one, sent(course, 'Late'))).toBe('not_enrolled');
    expect(await t.db.$count(surveyAnswers, eq(surveyAnswers.courseId, course.courseId))).toBe(0);
  });

  it('is nobody’s who is not enrolled, or in another company', async () => {
    const { courseId } = await asking();
    const userId = await seedPerson(t.db, org);
    const stranger = { organisationId: org, userId, courseId };
    expect(await finishMySurvey(t.db, stranger)).toBe('not_enrolled');
    const other = { ...stranger, organisationId: await seedOrganisation(t.db) };
    expect(await findMySurvey(t.db, other)).toEqual({ status: 'not_found' });
    expect(await finishMySurvey(t.db, other)).toBe('not_found');
  });

  it('keeps nothing when the promise or the questions are not what the learner saw', async () => {
    const course = await asking();
    const one = await finisher(course.courseId);
    const { stars, choice } = course;
    const bad = [
      sent(course, 'With a name', true),
      { withNames: false, answers: [{ questionId: randomUUID(), stars: 3 }] },
      { withNames: false, answers: [{ questionId: choice.id, stars: 3 }] },
      { withNames: false, answers: [{ questionId: stars.id, text: 'words' }] },
      { withNames: false, answers: [{ questionId: choice.id, optionId: randomUUID() }] },
    ];
    for (const answer of bad) {
      expect(await finishMySurvey(t.db, one, answer)).toBe('changed');
    }
    expect(await findMySurvey(t.db, one)).toMatchObject({ survey: { questions: [{}, {}, {}] } });
  });
});

describe('answers without a name', () => {
  it('are kept without the person or a time, and are not found by person', async () => {
    const course = await asking();
    const one = await finisher(course.courseId);
    await finishMySurvey(t.db, one, sent(course, 'Quiet words'));
    const kept = await t.db
      .select()
      .from(surveyAnswers)
      .where(eq(surveyAnswers.courseId, course.courseId));
    expect(kept).toMatchObject([{ userId: null, answeredAt: null, shown: false }]);
    expect(JSON.stringify(kept)).not.toContain(one.userId);
    expect(Object.keys(schema.surveyAsked).filter((name) => name.endsWith('At'))).toEqual([]);
    expect(await listSurveyAnswersOf(t.db, one)).toEqual([]);
  });

  it('keeps the pending group when the company moves', async () => {
    const course = await asking();
    const key = await finisher(course.courseId);
    await finishMySurvey(t.db, key, sent(course, 'First'));
    const { rows } = await readMovedPage(t.db, org, 'survey_answers');
    expect(rows.find((row) => row.course_id === course.courseId)).toMatchObject({
      waiting_for: [course.stars.id, course.text.id].sort().join(','),
      user_id: null,
      answered_at: null,
    });
  });

  it('groups responses to an added question separately', async () => {
    const course = await asking();
    for (const word of ['One', 'Two']) {
      await finishMySurvey(t.db, await finisher(course.courseId), sent(course, word));
    }
    const { courseId } = course;
    const old = await settingsOf(courseId);
    const questions = [...old.questions, { ...TEXT, text: 'Any suggestions?', options: [] }];
    expect(await saveSurvey(t.db, unnamed(org), courseId, { ...old, questions })).toBe('saved');
    const questionId = (await settingsOf(courseId)).questions[3].id;
    for (const [index, word] of ['One', 'Two', 'Three'].entries()) {
      const body = sent(course, word);
      body.answers.push({ questionId, text: word });
      await finishMySurvey(t.db, await finisher(courseId), body);
      const page = await listSurveyTexts(t.db, {
        organisationId: org,
        courseId,
        questionId,
        limit: 5,
      });
      expect(page.items).toHaveLength(index === 2 ? 3 : 0);
    }
  });

  it('starts a new round for changed options and keeps published results', async () => {
    const course = await asking();
    const send = async (body: string) =>
      finishMySurvey(t.db, await finisher(course.courseId), sent(course, body));
    for (const word of ['One', 'Two', 'Three', 'Four', 'Five']) {
      await send(word);
    }
    const updated = {
      ...course.choice,
      options: [...course.choice.options, { text: 'Too short' }],
    };
    expect(
      await saveSurvey(
        t.db,
        unnamed(org),
        course.courseId,
        wanted({
          questions: [course.stars, updated, course.text],
        }),
      ),
    ).toBe('saved');
    await send('Six');
    expect(await textsOf(course)).toHaveLength(3);
    await send('Seven');
    await send('Eight');
    expect(await textsOf(course)).toHaveLength(6);
  });

  it('drops answers from before names were shown when the questions change', async () => {
    const course = await asking();
    const { courseId } = course;
    await finishMySurvey(t.db, await finisher(courseId), sent(course, 'Early'));
    const waiting = async () =>
      (
        await t.db
          .select({ round: surveyAnswers.waitingFor })
          .from(surveyAnswers)
          .where(eq(surveyAnswers.courseId, courseId))
      ).filter(({ round }) => round !== null).length;
    const named = { ...(await settingsOf(courseId)), withNames: true };
    expect(await saveSurvey(t.db, unnamed(org), courseId, named)).toBe('saved');
    expect(await waiting()).toBe(1);
    const fewer = { ...named, questions: named.questions.slice(1) };
    expect(await saveSurvey(t.db, unnamed(org), courseId, fewer)).toBe('saved');
    expect(await waiting()).toBe(0);
  });

  it('groups matching question sets regardless of answer order', async () => {
    const course = await asking();
    const partial = { withNames: false, answers: [{ questionId: course.stars.id, stars: 4 }] };
    for (const body of [partial, partial, sent(course, 'First'), partial]) {
      await finishMySurvey(t.db, await finisher(course.courseId), body);
    }
    expect(await textsOf(course)).toEqual([]);
    const second = sent(course, 'Second');
    second.answers.reverse();
    await finishMySurvey(t.db, await finisher(course.courseId), second);
    await finishMySurvey(t.db, await finisher(course.courseId), sent(course, 'Third'));
    expect(await textsOf(course)).toHaveLength(3);
  });

  it('show up in groups of three, and count for nothing until then', async () => {
    const course = await asking();
    const key = { organisationId: org, courseId: course.courseId };
    const seen: number[][] = [];
    for (const words of ['a', 'b', 'c', 'd', 'e', 'f']) {
      await finishMySurvey(t.db, await finisher(course.courseId), sent(course, words));
      const { answers, tallies } = await tallySurvey(t.db, key);
      const stars = tallies.find(({ value }) => value === '4');
      seen.push([answers, stars?.count ?? 0, (await textsOf(course)).length]);
    }
    expect(SHOWN_TOGETHER).toBe(3);
    expect(seen).toEqual([0, 0, 3, 3, 3, 6].map((shown) => [shown, shown, shown]));
  });

  it('are listed over pages, each once, with no name or time', async () => {
    const course = await asking();
    const words = ['1', '2', '3', '4', '5', '6'];
    for (const one of words) {
      await finishMySurvey(t.db, await finisher(course.courseId), sent(course, one));
    }
    const asked = {
      organisationId: org,
      courseId: course.courseId,
      questionId: course.text.id,
      limit: 4,
    };
    const first = await listSurveyTexts(t.db, asked);
    const second = await listSurveyTexts(t.db, { ...asked, after: first.next! });
    const all = [...first.items, ...second.items];
    expect(second.next).toBeNull();
    expect(all.map(({ text }) => text).toSorted()).toEqual(words);
    expect(all.every((row) => row.userId === null && row.answeredAt === null)).toBe(true);
  });
});

describe('answers with a name', () => {
  it('are shown at once, found by person, and gone with the person', async () => {
    const course = await asking({ withNames: true });
    const one = await finisher(course.courseId);
    await finishMySurvey(t.db, one, sent(course, 'Signed', true));
    expect(await textsOf(course)).toMatchObject([{ text: 'Signed', userId: one.userId }]);
    expect(await listSurveyAnswersOf(t.db, one)).toMatchObject([{ courseId: course.courseId }]);
    await t.db.delete(users).where(eq(users.id, one.userId));
    expect(await textsOf(course)).toEqual([]);
  });

  it('have the email of someone who has no name yet', async () => {
    const course = await asking({ withNames: true });
    const one = await finisher(course.courseId);
    const email = `${one.userId}@example.org`;
    const isOne = eq(users.id, one.userId);
    await t.db.update(users).set({ displayName: null, email }).where(isOne);
    await finishMySurvey(t.db, one, sent(course, 'Signed', true));
    expect(await textsOf(course)).toMatchObject([{ text: 'Signed', name: email }]);
    await t.db.update(users).set({ displayName: 'Grace Mbeki' }).where(isOne);
    expect(await textsOf(course)).toMatchObject([{ name: 'Grace Mbeki' }]);
  });

  it('do not name anyone who answered before', async () => {
    const course = await asking();
    await finishMySurvey(t.db, await finisher(course.courseId), sent(course, 'Before'));
    await saveSurvey(t.db, unnamed(org), course.courseId, {
      ...(await settingsOf(course.courseId)),
      withNames: true,
    });
    const named = await finisher(course.courseId);
    await finishMySurvey(t.db, named, sent(course, 'After', true));
    expect((await textsOf(course)).map(({ text }) => text)).toEqual(['After']);
  });
});

it('goes with a course that nobody is enrolled in, and with an enrolment', async () => {
  const one = await seedEnrolment(t.db, org);
  await saveSurvey(t.db, unnamed(org), one.courseId, wanted());
  await t.db
    .insert(surveyAsked)
    .values({ enrolmentId: one.id, organisationId: org, outcome: 'sent' });
  await t.db.delete(enrolments).where(eq(enrolments.id, one.id));
  await t.db.delete(schema.courses).where(eq(schema.courses.id, one.courseId));
  expect(await t.db.$count(surveyAsked, eq(surveyAsked.enrolmentId, one.id))).toBe(0);
});
