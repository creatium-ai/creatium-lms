import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../../__tests__/course-seeds.js';
import { policy, seedActor, seedSignedIn } from '../../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { auditEvents, courses, courseTerms, enrolments, users } from '../../../schema.js';
import { GLOSSARY_LIMITS } from '../hold.js';
import {
  addTerm,
  declineTerm,
  deleteTerm,
  letSuggest,
  readGlossary,
  readMyGlossary,
  saveTerm,
  suggestTerm,
} from '../index.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const rights = policy('courses');
const MARGIN = { term: 'Margin', meaning: 'What is left after the costs.' };
const named = (term: string) => ({ id: crypto.randomUUID(), term, meaning: `About ${term}.` });
/** What an author saw of a term before saving it. */
const seen = ({ term, meaning }: { term: string; meaning: string }, waiting: boolean) => ({
  term,
  meaning,
  waiting,
});

/** A course with an author and two people in it, which takes suggestions unless said. */
async function world(suggestions = true) {
  const organisationId = await seedOrganisation(t.db);
  const author = await seedActor(t.db, organisationId, 'author');
  const courseId = await seedCourse(t.db, organisationId, { published: true });
  const people = [
    await seedSignedIn(t.db, organisationId),
    await seedSignedIn(t.db, organisationId),
  ] as const;
  await t.db
    .insert(enrolments)
    .values(people.map((userId) => ({ organisationId, userId, courseId })));
  const key = { organisationId, courseId };
  if (suggestions) {
    await letSuggest(t.db, author, rights, { courseId, suggestions });
  }
  return {
    ...{ key, author, courseId, people },
    suggest: (term = named('Margin'), userId: string = people[0]) =>
      suggestTerm(t.db, { ...key, userId }, term),
    add: (term = named('Margin')) => addTerm(t.db, author, rights, { courseId, ...term }),
    save: (edit: Omit<Parameters<typeof saveTerm>[3], 'courseId'>) =>
      saveTerm(t.db, author, rights, { courseId, ...edit }),
    decline: (id: string) => declineTerm(t.db, author, rights, { courseId, id }),
    remove: (id: string) => deleteTerm(t.db, author, rights, { courseId, id }),
    all: () => readGlossary(t.db, key),
    seenBy: (userId: string) => readMyGlossary(t.db, { ...key, userId }),
    log: async () =>
      (
        await t.db
          .select({ action: auditEvents.action, details: auditEvents.details })
          .from(auditEvents)
          .where(eq(auditEvents.targetId, courseId))
          .orderBy(auditEvents.createdAt)
      ).map(({ action, details }) => [action, details]),
  };
}

describe('a suggestion', () => {
  it('is taken only once an author lets people suggest, and stays when that ends', async () => {
    const w = await world(false);
    expect(await w.suggest()).toBe('closed');
    await letSuggest(t.db, w.author, rights, { courseId: w.courseId, suggestions: true });
    expect(await w.suggest()).toBe('saved');
    await letSuggest(t.db, w.author, rights, { courseId: w.courseId, suggestions: false });
    expect(await w.suggest(named('Escrow'))).toBe('closed');
    expect(await w.all()).toMatchObject({ suggestions: false, waitingCount: 1 });
    expect(await w.log()).toEqual([
      ['course.updated', { changed: ['glossary'] }],
      ['course.updated', { changed: ['glossary'] }],
    ]);
  });

  it('is seen by nobody but its person and the authors until it is accepted', async () => {
    const w = await world();
    const [asha, ravi] = w.people;
    const sent = { id: crypto.randomUUID(), ...MARGIN };
    await w.suggest(sent, asha);
    expect(await w.seenBy(asha)).toMatchObject({ terms: [], mine: [{ ...sent, declined: false }] });
    expect(await w.seenBy(ravi)).toEqual({ suggestions: true, terms: [], mine: [] });
    expect(await w.all()).toMatchObject({ terms: [], waiting: [sent], waitingCount: 1 });

    const meaning = 'What a sale leaves.';
    const was = { ...MARGIN, waiting: true };
    expect(await w.save({ ...sent, meaning, was })).toMatchObject({ status: 'saved' });
    const accepted = { suggestions: true, terms: [{ ...sent, meaning }], mine: [] };
    expect(await w.seenBy(ravi)).toEqual(accepted);
    expect(await w.seenBy(asha)).toEqual(accepted);
    expect((await w.log()).at(-1)).toEqual(['course.term_added', { title: 'Margin' }]);
  });

  it('that is declined is shown to its person alone, and the log keeps no words of it', async () => {
    const w = await world();
    const sent = named('Margin');
    await w.suggest(sent);
    expect(await w.decline(sent.id)).toEqual({ status: 'declined' });
    expect(await w.decline(sent.id)).toEqual({ status: 'declined' });
    expect(await w.seenBy(w.people[0])).toMatchObject({ mine: [{ declined: true }] });
    expect(await w.seenBy(w.people[1])).toMatchObject({ terms: [], mine: [] });
    expect(await w.all()).toMatchObject({ terms: [], waiting: [] });
    expect((await w.log()).slice(1)).toEqual([['course.term_declined', {}]]);
    const late = await w.save({ ...sent, was: seen(sent, true) });
    expect(late).toEqual({ status: 'changed_meanwhile', fields: ['waiting'] });
  });

  it('sent again after a lost answer is one, and another person cannot use its id', async () => {
    const w = await world();
    const sent = named('Margin');
    expect([await w.suggest(sent), await w.suggest(sent)]).toEqual(['saved', 'saved']);
    expect(await w.all()).toMatchObject({ waitingCount: 1 });
    expect(await w.suggest(sent, w.people[1])).toBe('taken');
  });

  it('of a word that is explained, or that the person has waiting, is not taken', async () => {
    const w = await world();
    await w.add(named('Escrow'));
    expect(await w.suggest(named('ESCROW'))).toBe('known');
    expect(await w.suggest(named('Margin'))).toBe('saved');
    expect(await w.suggest(named('margin'))).toBe('known');
    expect(await w.suggest(named('margin'), w.people[1])).toBe('saved');
  });

  it('has a limit for each person: of those that wait, and of a day', async () => {
    const w = await world();
    const sent = Array.from({ length: GLOSSARY_LIMITS.aDay }, (_, at) => named(`Word ${at}`));
    for (const [at, one] of sent.entries()) {
      if (at > 0 && at % GLOSSARY_LIMITS.waiting === 0) {
        expect(await w.suggest(named('One more'))).toBe('waiting');
        await Promise.all(sent.slice(0, at).map(({ id }) => w.decline(id)));
      }
      expect(await w.suggest(one)).toBe('saved');
    }
    expect(await w.suggest(named('One more'), w.people[1])).toBe('saved');
    await Promise.all(sent.map(({ id }) => w.decline(id)));
    expect(await w.suggest(named('One more'))).toBe('today');
    await t.db
      .update(courseTerms)
      .set({ createdAt: sql`now() - interval '2 days'` })
      .where(eq(courseTerms.suggestedBy, w.people[0]));
    expect(await w.suggest(named('One more'))).toBe('saved');
  });

  it('keeps its words and loses its person when they are deleted', async () => {
    const w = await world();
    await w.suggest();
    await t.db.delete(users).where(eq(users.id, w.people[0]));
    expect(await w.all()).toMatchObject({ waitingCount: 1 });
    const rows = await t.db.select().from(courseTerms).where(eq(courseTerms.courseId, w.courseId));
    expect(rows).toMatchObject([{ suggestedBy: null }]);
  });
});

describe('who reads a glossary', () => {
  it.each([
    ['was taken out of the course', { removedAt: new Date() }],
    ['has no access any more', { endsAt: new Date(0) }],
  ])('is nobody who %s', async (_why, change) => {
    const w = await world();
    const [asha] = w.people;
    await w.add();
    expect(await w.seenBy(asha)).toMatchObject({ terms: [{ term: 'Margin' }] });
    const mine = and(eq(enrolments.userId, asha), eq(enrolments.courseId, w.courseId));
    await t.db.update(enrolments).set(change).where(mine);
    expect(await w.seenBy(asha)).toBeUndefined();
    expect(await w.suggest(named('Escrow'))).toBe('not_found');
  });

  it('is nobody who never had the course', async () => {
    const w = await world();
    const outsider = await seedSignedIn(t.db, w.key.organisationId);
    expect(await w.seenBy(outsider)).toBeUndefined();
    expect(await w.suggest(named('Escrow'), outsider)).toBe('not_found');
  });

  it('is nobody once the course is a draft or deleted', async () => {
    const w = await world();
    const set = (change: Partial<typeof courses.$inferInsert>) =>
      t.db.update(courses).set(change).where(eq(courses.id, w.courseId));
    await set({ published: false });
    expect(await w.seenBy(w.people[0])).toBeUndefined();
    expect(await w.all()).toBeDefined();
    await set({ deletedAt: new Date() });
    expect(await w.all()).toBeUndefined();
    expect(await w.add()).toEqual({ status: 'not_found' });
  });
});

describe('what an author writes', () => {
  it('is one of each word, whatever its case, in the order of the alphabet', async () => {
    const w = await world();
    const first = named('margin');
    expect(await w.add(first)).toMatchObject({ status: 'saved' });
    expect(await w.add(first)).toMatchObject({ status: 'saved' });
    expect(await w.add({ ...first, meaning: 'Else' })).toEqual({ status: 'taken' });
    expect(await w.add(named('Margin'))).toEqual({ status: 'known' });
    const escrow = named('Escrow');
    await w.add(escrow);
    expect((await w.all())?.terms.map(({ term }) => term)).toEqual(['Escrow', 'margin']);
    const was = seen(escrow, false);
    expect(await w.save({ ...escrow, term: 'MARGIN', was })).toEqual({ status: 'known' });
    expect(await w.save({ ...escrow, term: 'ESCROW', was })).toMatchObject({ status: 'saved' });
    expect((await w.log()).slice(1)).toEqual([
      ['course.term_added', { title: 'margin' }],
      ['course.term_added', { title: 'Escrow' }],
      ['course.term_changed', { title: 'ESCROW' }],
    ]);
  });

  it('never replaces what someone else saved meanwhile', async () => {
    const w = await world();
    const one = named('Margin');
    await w.add(one);
    const was = { term: one.term, meaning: 'Something older', waiting: false };
    expect(await w.save({ ...one, meaning: 'Mine', was })).toEqual({
      status: 'changed_meanwhile',
      fields: ['meaning'],
    });
    expect(await w.save({ ...one, was })).toMatchObject({ status: 'saved' });
    expect((await w.all())?.terms).toEqual([one]);
    expect(await w.decline(one.id)).toEqual({ status: 'changed_meanwhile' });
  });

  it('stops at the most a glossary holds, also for a suggestion', async () => {
    const w = await world();
    const sent = named('One more');
    await w.suggest(sent);
    await t.db.insert(courseTerms).values(
      Array.from({ length: GLOSSARY_LIMITS.terms }, (_, at) => ({
        ...w.key,
        ...named(`Word ${at}`),
        state: 'accepted' as const,
      })),
    );
    expect(await w.add(named('Another'))).toEqual({ status: 'full' });
    expect(await w.save({ ...sent, was: seen(sent, true) })).toEqual({ status: 'full' });
  });

  it('can be taken out again, and a suggestion cannot be deleted that way', async () => {
    const w = await world();
    const [written, sent] = [named('Margin'), named('Escrow')];
    await w.add(written);
    await w.suggest(sent);
    expect(await w.remove(sent.id)).toEqual({ status: 'not_found' });
    expect(await w.remove(written.id)).toEqual({ status: 'deleted' });
    expect(await w.all()).toMatchObject({ terms: [], waitingCount: 1 });
    expect((await w.log()).at(-1)).toEqual(['course.term_deleted', { title: 'Margin' }]);
  });

  it('is refused to who may not change courses, and across companies', async () => {
    const [w, other] = [await world(), await world()];
    const learner = { ...w.author, id: w.people[0] };
    const one = { courseId: w.courseId, ...named('Margin') };
    expect(await addTerm(t.db, learner, rights, one)).toEqual({ status: 'not_allowed' });
    expect(await addTerm(t.db, other.author, rights, one)).toEqual({ status: 'not_found' });
    await w.add(one);
    const key = { courseId: other.courseId, id: one.id };
    expect(await deleteTerm(t.db, other.author, rights, key)).toEqual({ status: 'not_found' });
    expect((await w.all())?.terms).toHaveLength(1);
  });
});
