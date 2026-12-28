import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hideItem, seedInModules, type InModules } from '../../__tests__/course-item-seeds.js';
import { LINK_CONTENT, seedCourse, seedEnrolment, unnamed } from '../../__tests__/course-seeds.js';
import { LINK_ITEM, seedItem } from '../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import * as schema from '../../schema.js';
import { type LessonPlace } from '../place.js';
import { searchMyLessons } from '../search.js';

const { courseItems, courses, enrolments } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

type Learner = Pick<InModules, 'organisationId' | 'userId'>;

const search = ({ organisationId, userId }: Learner, after?: LessonPlace, limit = 2) =>
  searchMyLessons(t.db, { organisationId, userId, typed: 'guide', after, limit });
const titlesOf = (page: Awaited<ReturnType<typeof search>>) =>
  page && page.items.map(({ title }) => title);

/** Five lessons in one course, of which a page shows the first two. */
async function afterTwo() {
  const lessons = ['1', '2', '3', '4', '5'].map((n) => ({ ...LINK_ITEM, title: `Guide ${n}` }));
  const who = await seedInModules(t.db, org, lessons);
  const { next } = (await search(who))!;
  return { who, next: next! };
}
const setItem = (id: string, values: Partial<typeof courseItems.$inferInsert>) =>
  t.db.update(courseItems).set(values).where(eq(courseItems.id, id));
/** What a save does to the lessons behind one that comes or goes. */
const count = async (ids: string[], from: number) => {
  for (const [index, id] of ids.entries()) {
    await setItem(id, { position: from + index });
  }
};

describe('the next page of the lessons found', () => {
  it('has the rest, whatever is found first: titles, descriptions or pages', async () => {
    const who = await seedInModules(t.db, org, [
      { ...LINK_ITEM, title: 'One', description: 'A guide' },
      { ...LINK_ITEM, title: 'Guide two' },
      { ...LINK_ITEM, title: 'Three', description: 'The guide' },
      { ...LINK_ITEM, title: 'Guide four' },
    ]);
    const plain = { ...LINK_CONTENT, title: 'Plain', description: 'Guide of its own' };
    const courseId = await seedCourse(t.db, org, plain);
    const createdAt = new Date('2020-01-01T00:00:00Z');
    const mine = { organisationId: org, userId: who.userId, courseId, createdAt };
    await t.db.insert(enrolments).values(mine);
    const seen: (string | null)[] = [];
    let after: LessonPlace | null | undefined;
    while (after !== null) {
      const page = await search(who, after, 1);
      seen.push(...(titlesOf(page) ?? ['moved']));
      after = page?.next ?? null;
    }
    expect(seen).toEqual(['Guide two', 'Guide four', 'One', 'Three', 'Plain']);
  });

  it('says nothing of the words, or of what is written, in its place', async () => {
    const { who, next } = await afterTwo();
    expect(next).toEqual({
      tier: 0,
      at: expect.stringMatching(/^\d{4}-.*\.\d{6}Z$/),
      courseId: who.courseId,
      scope: expect.stringMatching(/^[a-f0-9]{64}$/),
      revision: 0,
      module: 0,
      item: 1,
      itemId: who.items[1],
    });
  });

  it('goes on when the last lesson shown has another title, or its course was taken back', async () => {
    const renamed = await afterTwo();
    await setItem(renamed.who.items[1], { title: 'Other words' });
    expect(titlesOf(await search(renamed.who, renamed.next))).toEqual(['Guide 3', 'Guide 4']);

    const goes = await afterTwo();
    const courseId = await seedCourse(t.db, org, { ...LINK_CONTENT, description: 'Guide' });
    const createdAt = new Date('2020-01-01T00:00:00Z');
    const { userId } = goes.who;
    await t.db.insert(enrolments).values({ organisationId: org, userId, courseId, createdAt });
    await t.db.delete(enrolments).where(eq(enrolments.id, goes.who.id));
    expect((await search(goes.who, goes.next))?.items).toMatchObject([{ courseId }]);
  });

  it('has to start again when the last lesson shown is found by its description now', async () => {
    const { who, next } = await afterTwo();
    await setItem(who.items[1], { title: 'Updated', description: 'A guide' });
    expect(await search(who, next, 10)).toBeNull();
    const again = titlesOf(await search(who, undefined, 10));
    expect(again).toEqual(['Guide 1', 'Guide 3', 'Guide 4', 'Guide 5', 'Updated']);
  });

  it('has to start again when the last lesson shown is found by its title now', async () => {
    const who = await seedInModules(t.db, org, [
      { ...LINK_ITEM, title: 'One', description: 'A guide' },
      { ...LINK_ITEM, title: 'Two', description: 'A guide' },
      { ...LINK_ITEM, title: 'Three', description: 'A guide' },
    ]);
    const { next } = (await search(who, undefined, 1))!;
    await setItem(who.items[0], { title: 'Guide one' });
    await setItem(who.items[2], { title: 'Guide three' });
    expect(await search(who, next!)).toBeNull();
    expect(titlesOf(await search(who, undefined, 3))).toEqual(['Guide one', 'Guide three', 'Two']);
  });

  it('has to start again when the person got the course of the last lesson anew', async () => {
    const { who, next } = await afterTwo();
    const createdAt = new Date('2100-01-01T00:00:00Z');
    await t.db.update(enrolments).set({ createdAt }).where(eq(enrolments.id, who.id));
    expect(await search(who, next)).toBeNull();
  });

  it('starts again when two lessons trade places across the last one shown', async () => {
    const { who, next } = await afterTwo();
    const items = [2, 1, 0, 3, 4].map((i) => ({
      id: who.items[i],
      title: `Guide ${i + 1}`,
      description: null,
    }));
    const saved = await saveCourseModules(t.db, unnamed(org), {
      courseId: who.courseId,
      revision: 0,
      modules: [{ id: who.module.id, title: 'Module 1', items }],
    });
    expect(saved).toMatchObject({ status: 'saved', course: { revision: 1 } });
    expect(await search(who, next)).toBeNull();
    expect(titlesOf(await search(who))).toEqual(['Guide 3', 'Guide 2']);
  });

  it('treats a cursor for another learner’s course like one for a missing course', async () => {
    const { who } = await afterTwo();
    const { next } = await afterTwo();
    expect(await search(who, next)).toBeNull();
    expect(await search(who, { ...next, courseId: crypto.randomUUID() })).toBeNull();
  });

  it('cannot tell whether a lesson moved after its course was unpublished', async () => {
    const { who, next } = await afterTwo();
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, who.courseId));
    expect(await search(who, next)).toEqual({ items: [], next: null });
    await setItem(who.items[1], { position: 99 });
    expect(await search(who, next)).toEqual({ items: [], next: null });
  });

  it.each<[string, (who: InModules) => Promise<unknown>]>([
    [
      'a lesson came before it',
      async ({ items, module }) => {
        await count(items, 1);
        await seedItem(t.db, module, 0, { ...LINK_ITEM, title: 'Guide 0' });
      },
    ],
    [
      'a lesson before it went',
      async ({ items: [first, ...others] }) => {
        await hideItem(t.db, first);
        await count(others, 0);
      },
    ],
    [
      'it went itself',
      async ({ items: [first, last, ...others] }) => {
        await hideItem(t.db, last);
        await count([first, ...others], 0);
      },
    ],
    [
      'it is the last of its course now',
      async ({ items: [first, last, ...others] }) => count([first, ...others, last], 0),
    ],
  ])('has to start again when %s, as another would be left out or come twice', async (_, save) => {
    const { who, next } = await afterTwo();
    await save(who);
    expect(await search(who, next)).toBeNull();
    expect(titlesOf(await search(who))).toHaveLength(2);
  });

  it('has to start again when a course that was one lesson has modules now', async () => {
    const who = await seedEnrolment(t.db, org, { ...LINK_CONTENT, description: 'Guide' });
    const courseId = await seedCourse(t.db, org, { ...LINK_CONTENT, description: 'Guide' });
    const createdAt = new Date('2020-01-01T00:00:00Z');
    const { userId } = who;
    await t.db.insert(enrolments).values({ organisationId: org, userId, courseId, createdAt });
    const { next } = (await search(who, undefined, 1))!;
    expect(await search(who, next!)).toMatchObject({ items: [{ courseId }] });
    const divided = { hasModules: true, kind: null, contentUrl: null, completionRule: null };
    await t.db.update(courses).set(divided).where(eq(courses.id, who.courseId));
    expect(await search(who, next!)).toBeNull();
  });

  it('is not told apart for a lesson of another company and one that is not there', async () => {
    const { who, next } = await afterTwo();
    const other = await seedInModules(t.db, await seedOrganisation(t.db), [LINK_ITEM, LINK_ITEM]);
    const theirs = { courseId: other.courseId, itemId: other.items[1] };
    expect(await search(who, { ...next, ...theirs })).toBeNull();
    expect(await search(who, { ...next, itemId: crypto.randomUUID() })).toBeNull();
  });
});
