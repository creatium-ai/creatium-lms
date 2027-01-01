import { Question, QuestionList } from '@open-lms/contracts';
import { QUESTION, seedOrganisation, seedQuestion } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let author: Actor;
let second: Actor;
beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
  second = await w.actor(['author']);
});
afterAll(async () => {
  await w.close();
});

const TEXT = { kind: 'text', text: 'Who is the site lead?', accepted: ['Asha', 'Asha Rao'] };
const add = async (body: object = TEXT) => {
  const answer = await author.call('post', '/questions', body);
  expect(answer.status).toBe(201);
  return Question.parse(answer.body);
};
const list = async (query = '') =>
  QuestionList.parse((await author.call('get', `/questions${query}`)).body);

describe('the question bank', () => {
  it('keeps a question with its right answers', async () => {
    const added = await add({ ...TEXT, explanation: ' ', category: 'People' });
    expect(added).toMatchObject({ ...TEXT, explanation: null, category: 'People', options: [] });
    expect((await second.call('get', `/questions/${added.id}`)).body).toEqual(added);
    expect((await list('?category=people&search=LEAD')).items).toEqual([added]);
    expect((await list()).categories).toContain('People');
  });

  it('refuses the change of someone who saw it as it was before', async () => {
    const { id, updatedAt: seenUpdatedAt } = await add();
    const save = (by: Actor, text: string) =>
      by.call('put', `/questions/${id}`, { ...TEXT, text, seenUpdatedAt });
    expect((await save(author, 'Who leads the site?')).status).toBe(200);
    const late = await save(second, 'Who is in charge?');
    expect([late.status, late.body.error.code]).toEqual([409, 'conflict']);
    expect((await author.call('get', `/questions/${id}`)).body.text).toBe('Who leads the site?');
  });

  it('puts a question away and brings it back', async () => {
    const { id } = await add({ ...TEXT, text: 'Is this one kept?' });
    const found = async (query: string) => (await list(`?search=kept${query}`)).total;
    expect((await author.call('post', `/questions/${id}/archive`)).body.archivedAt).not.toBeNull();
    expect([await found(''), await found('&archived=true')]).toEqual([0, 1]);
    await author.call('post', `/questions/${id}/restore`);
    expect([await found(''), await found('&archived=true')]).toEqual([1, 0]);
  });

  it('shows nobody else the questions, as they have the right answers', async () => {
    const { id } = await add();
    for (const actor of [await w.actor(), await w.actor(['manager'])]) {
      expect((await actor.call('get', '/questions')).status).toBe(403);
      expect((await actor.call('get', `/questions/${id}`)).status).toBe(403);
      expect((await actor.call('post', '/questions', TEXT)).status).toBe(403);
    }
  });

  it('has no question of another company', async () => {
    const theirs = await seedQuestion(w.db, await seedOrganisation(w.db));
    const seenUpdatedAt = new Date().toISOString();
    const answers = [
      await author.call('get', `/questions/${theirs}`),
      await author.call('put', `/questions/${theirs}`, { ...QUESTION, seenUpdatedAt }),
      await author.call('post', `/questions/${theirs}/archive`),
    ];
    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404]);
  });
});
