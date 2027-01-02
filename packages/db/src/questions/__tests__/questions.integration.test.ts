import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import { QUESTION, RIGHT_OPTION, seedQuestion } from '../../__tests__/question-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { questions } from '../../schema.js';
import {
  addQuestion,
  findQuestion,
  listQuestions,
  questionCategories,
  saveQuestion,
  setQuestionArchived,
  type QuestionResult,
} from '../index.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const rights = policy('courses');
const done = (result: QuestionResult) => {
  if (result.status !== 'done') {
    throw new Error(result.status);
  }
  return result.question;
};

async function bank() {
  const organisationId = await seedOrganisation(t.db);
  const author = await seedActor(t.db, organisationId, 'author');
  return {
    organisationId,
    author,
    add: (values = {}) => addQuestion(t.db, author, rights, { ...QUESTION, ...values }),
    actions: async (id: string) => (await auditAbout(t.db, id)).map(({ action }) => action),
  };
}

describe('adding a question', () => {
  it('gives each new option an id, and adds nothing when it is sent again', async () => {
    const { add, actions, organisationId } = await bank();
    const key = crypto.randomUUID();
    const options = QUESTION.options.map(({ text, right }) => ({ text, right }));
    const first = done(await add({ key, options }));
    expect(first.options).toEqual(
      options.map((option) => ({ ...option, id: expect.any(String) as string })),
    );
    expect(done(await add({ key, options })).id).toBe(first.id);
    expect(await t.db.$count(questions, eq(questions.organisationId, organisationId))).toBe(1);
    expect(await actions(first.id)).toEqual(['question.created']);
  });

  it('is for those who may change courses', async () => {
    const { organisationId } = await bank();
    const manager = await seedActor(t.db, organisationId, 'manager');
    expect(await addQuestion(t.db, manager, rights, QUESTION)).toEqual({ status: 'not_allowed' });
  });
});

describe('changing a question', () => {
  it('keeps the first of two changes, and refuses the second', async () => {
    const { add, author, actions } = await bank();
    const { id, updatedAt: seen } = done(await add());
    const save = (text: string, at = seen) =>
      saveQuestion(t.db, author, rights, id, { values: { ...QUESTION, text }, seen: at });
    const changed = done(await save('Who is called first?'));
    expect(changed.options[0]?.id).toBe(RIGHT_OPTION);
    expect(await save('Whom do you call?')).toEqual({ status: 'changed_elsewhere' });
    // The same change sent twice has nothing to lose.
    expect(done(await save('Who is called first?')).updatedAt).toEqual(changed.updatedAt);
    expect(done(await save('Whom do you call?', changed.updatedAt)).text).toBe('Whom do you call?');
    expect(await actions(id)).toHaveLength(3);
  });

  it('is never of another company', async () => {
    const mine = await bank();
    const id = await seedQuestion(t.db, await seedOrganisation(t.db));
    const change = { values: QUESTION, seen: new Date() };
    const missing = { status: 'not_found' };
    expect(await saveQuestion(t.db, mine.author, rights, id, change)).toEqual(missing);
    expect(await setQuestionArchived(t.db, mine.author, rights, id, true)).toEqual(missing);
    expect(await findQuestion(t.db, mine.organisationId, id)).toBeUndefined();
  });
});

describe('the list', () => {
  it('finds by words and category, and leaves out what was archived', async () => {
    const { organisationId, author, actions } = await bank();
    const first = await seedQuestion(t.db, organisationId, { createdAt: new Date(1) });
    const second = await seedQuestion(t.db, organisationId, {
      text: 'What does José do next?',
      category: 'safety',
      createdAt: new Date(2),
    });
    const third = await seedQuestion(t.db, organisationId, {
      text: 'How much?',
      category: 'Sales',
    });
    const ids = async (filter: object = {}) => {
      const base = { organisationId, archived: false, limit: 10 };
      return (await listQuestions(t.db, { ...base, ...filter })).items.map(({ id }) => id);
    };
    expect(await ids()).toEqual([third, second, first]);
    expect(await ids({ search: 'jose' })).toEqual([second]);
    expect(await ids({ category: 'SAFETY' })).toEqual([second, first]);
    expect(
      (await questionCategories(t.db, organisationId)).map((name) => name.toLowerCase()),
    ).toEqual(['safety', 'sales']);

    await setQuestionArchived(t.db, author, rights, third, true);
    await setQuestionArchived(t.db, author, rights, third, true);
    expect(await ids()).toEqual([second, first]);
    expect(await ids({ archived: true })).toEqual([third]);
    await setQuestionArchived(t.db, author, rights, third, false);
    expect(await ids()).toEqual([third, second, first]);
    expect((await actions(third)).sort()).toEqual(['question.archived', 'question.restored']);
  });

  it('goes on after the last one of a page', async () => {
    const { organisationId, add } = await bank();
    await add();
    await add();
    const base = { organisationId, archived: false, limit: 1 };
    const page = await listQuestions(t.db, base);
    expect([page.items.length, page.total]).toEqual([1, 2]);
    const rest = await listQuestions(t.db, { ...base, after: page.next ?? undefined });
    expect(rest.next).toBeNull();
    expect(rest.items[0]?.id).not.toBe(page.items[0]?.id);
  });
});
