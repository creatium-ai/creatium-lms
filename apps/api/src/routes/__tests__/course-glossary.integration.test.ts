import {
  CourseGlossary,
  MAX_GLOSSARY_TERMS,
  MAX_TERMS_A_DAY,
  MAX_WAITING_TERMS,
  MyGlossary,
  WAITING_TERMS_SHOWN,
} from '@open-lms/contracts';
import { GLOSSARY_LIMITS, schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let author: Actor;
beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});
afterAll(async () => {
  await w.close();
});

const WORDS = { term: 'Margin', meaning: 'What is left.\n<b>Not bold</b>' };
const body = (more: object = {}) => ({ id: crypto.randomUUID(), ...WORDS, ...more });

async function course(suggestions = true) {
  const id = await seedCourse(w.db, w.org, { published: true });
  const [learner, other] = [await w.actor(), await w.actor()];
  await w.db
    .insert(schema.enrolments)
    .values(
      [learner, other].map((one) => ({ organisationId: w.org, userId: one.id, courseId: id })),
    );
  const path = `/courses/${id}/glossary`;
  if (suggestions) {
    expect((await author.call('put', path, { suggestions })).status).toBe(200);
  }
  return { id, learner, other, path, terms: `${path}/terms`, mine: `/me${path}` };
}
const paths = (reply: Awaited<ReturnType<Actor['call']>>): string[] =>
  ((reply.body.error.details ?? []) as { path: string }[]).map(({ path }) => path);

it('has the same limits in the contracts as in the database', () => {
  expect(GLOSSARY_LIMITS).toEqual({
    terms: MAX_GLOSSARY_TERMS,
    waiting: MAX_WAITING_TERMS,
    aDay: MAX_TERMS_A_DAY,
    shown: WAITING_TERMS_SHOWN,
  });
});

describe('suggesting a term', () => {
  it('is off until an author turns it on', async () => {
    const { learner, path, mine } = await course(false);
    expect(MyGlossary.parse((await learner.call('get', mine)).body).suggestions).toBe(false);
    const refused = await learner.call('post', mine, body());
    expect([refused.status, paths(refused)]).toEqual([409, ['suggestions']]);
    await author.call('put', path, { suggestions: true });
    expect((await learner.call('post', mine, body())).status).toBe(200);
  });

  it('shows it to others only once accepted, and says to nobody whose it was', async () => {
    const { learner, other, path, terms, mine } = await course();
    const sent = body();
    const answer = await learner.call('post', mine, sent);
    expect(MyGlossary.parse(answer.body).mine).toEqual([{ ...sent, declined: false }]);
    expect((await other.call('get', mine)).text).not.toContain('Margin');

    const list = await author.call('get', path);
    expect(CourseGlossary.parse(list.body)).toMatchObject({ waiting: [sent], waitingCount: 1 });
    expect(list.text).not.toContain(learner.id);

    const edit = { ...WORDS, term: 'Gross margin', was: { ...WORDS, waiting: true } };
    expect((await author.call('put', `${terms}/${sent.id}`, edit)).status).toBe(200);
    const seen = await other.call('get', mine);
    expect(seen.body).toEqual({
      suggestions: true,
      terms: [{ ...sent, term: 'Gross margin' }],
      mine: [],
    });
    expect(seen.text).not.toContain(learner.id);
  });

  it('has a limit for each person, and says which word is there already', async () => {
    const { learner, mine, terms } = await course();
    await author.call('post', terms, body({ term: 'Escrow' }));
    const known = await learner.call('post', mine, body({ term: 'escrow' }));
    expect([known.status, paths(known)]).toEqual([409, ['body.term']]);
    for (let at = 0; at < MAX_WAITING_TERMS; at += 1) {
      const sent = await learner.call('post', mine, body({ term: `Word ${at}` }));
      expect(sent.status).toBe(200);
    }
    const over = await learner.call('post', mine, body({ term: 'One more' }));
    expect([over.status, paths(over)]).toEqual([429, ['waiting']]);
  });

  it.each([
    ['no words', { meaning: ' ' }],
    ['a term of two lines', { term: 'a\nb' }],
    ['a long term', { term: 'a'.repeat(81) }],
    ['a long meaning', { meaning: 'a'.repeat(401) }],
    ['a hidden character', { meaning: 'a\u0000b' }],
    ['something else', { state: 'accepted' }],
  ])('takes none with %s', async (_what, more) => {
    const { learner, mine, terms } = await course();
    expect((await learner.call('post', mine, body(more))).status).toBe(400);
    expect((await author.call('post', terms, body(more))).status).toBe(400);
  });

  it('is nothing, and no hint of it, for who does not have the course', async () => {
    const { mine } = await course();
    const outsider = await w.actor();
    for (const ask of [
      () => outsider.call('get', mine),
      () => outsider.call('post', mine, body()),
      () => author.call('get', mine),
    ]) {
      expect((await ask()).status).toBe(404);
    }
  });
});

describe('deciding on one', () => {
  it('declines it once, and not after it was accepted', async () => {
    const { learner, terms, mine } = await course();
    const [first, second] = [body(), body({ term: 'Escrow' })];
    await learner.call('post', mine, first);
    await learner.call('post', mine, second);
    expect((await author.call('post', `${terms}/${first.id}/decline`)).status).toBe(204);
    const { body: after } = await learner.call('get', mine);
    expect(after.mine.map((one: { declined: boolean }) => one.declined)).toEqual([false, true]);

    const was = { term: 'Escrow', meaning: WORDS.meaning, waiting: true };
    const edit = { term: 'Escrow', meaning: WORDS.meaning, was };
    await author.call('put', `${terms}/${second.id}`, edit);
    const late = await author.call('post', `${terms}/${second.id}/decline`);
    expect([late.status, paths(late)]).toEqual([409, ['waiting']]);
    const gone = await author.call('put', `${terms}/${first.id}`, {
      ...WORDS,
      was: { ...WORDS, waiting: true },
    });
    expect([gone.status, paths(gone)]).toEqual([409, ['waiting']]);
  });

  it('is only for someone who may change the course', async () => {
    const { learner, path, terms, mine } = await course();
    const sent = body();
    await learner.call('post', mine, sent);
    const manager = await w.actor(['manager']);
    for (const person of [learner, manager]) {
      expect((await person.call('get', path)).status).toBe(403);
      expect((await person.call('put', path, { suggestions: false })).status).toBe(403);
      expect((await person.call('post', terms, body())).status).toBe(403);
      expect((await person.call('post', `${terms}/${sent.id}/decline`)).status).toBe(403);
    }
  });
});
