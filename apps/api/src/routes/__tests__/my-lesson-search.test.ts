import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { ErrorBody, FoundLessons } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { PAGE_ITEM, seedInModules, seedPage } from '@open-lms/db/testing';
import { encodeCursor } from '../../cursor.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let learner: Actor;

beforeAll(async () => {
  w = await openWorld();
  learner = await w.actor();
  const { pageId } = await seedPage(w.db, w.org, 'Ask <b>why</b> before you negotiate.');
  const lessons = Array.from({ length: 12 }, (_unused, index) => ({
    title: `Topic ${index}`,
  }));
  const { courseId } = await seedInModules(w.db, w.org, [
    { ...PAGE_ITEM, title: 'Talking', pageId },
    ...lessons,
  ]);
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: w.org, userId: learner.id, courseId });
});
afterAll(() => w.close());

const search = (query: string, who = learner) => who.call('get', `/me/lesson-search?${query}`);

describe('GET /me/lesson-search', () => {
  it('answers with the lesson and plain text around the match', async () => {
    const { items } = FoundLessons.parse((await search('q=negotiate')).body);
    expect(items).toMatchObject([
      {
        title: 'Talking',
        piece: { text: 'Ask <b>why</b> before you negotiate.', marks: [[26, 35]] },
      },
    ]);
  });

  it('gives ten at a time, and the rest by its cursor', async () => {
    const first = FoundLessons.parse((await search('q=topic')).body);
    expect(first.items).toHaveLength(10);
    const rest = FoundLessons.parse(
      (await search(`q=topic&cursor=${first.nextCursor ?? ''}`)).body,
    );
    expect(rest.items).toHaveLength(2);
    expect(rest.nextCursor).toBeNull();
    const topics = [...first.items, ...rest.items];
    for (const topic of topics) {
      expect(topic).toMatchObject({ kind: 'link', itemId: expect.any(String) });
    }
    expect(new Set(topics.map(({ itemId }) => itemId)).size).toBe(12);
  });

  it('finds nothing for someone without the course, here or in another company', async () => {
    for (const who of [await w.actor(['admin']), await w.actor([], w.otherOrg)]) {
      expect((await search('q=topic', who)).body).toEqual({ items: [], nextCursor: null });
    }
  });

  it('says so when it cannot go on, as after a save that moved the last lesson shown', async () => {
    const first = FoundLessons.parse((await search('q=topic')).body);
    const { itemId } = first.items[9];
    await w.db
      .update(schema.courseItems)
      .set({ position: 99 })
      .where(eq(schema.courseItems.id, itemId!));
    const res = await search(`q=topic&cursor=${first.nextCursor}`);
    expect(res.status).toBe(400);
    expect(ErrorBody.parse(res.body).error.details).toEqual([
      { path: 'query.cursor', message: 'This cursor no longer points into the list' },
    ]);
  });

  const PLACE = {
    tier: 0,
    at: '2026-02-20T00:00:00.000000Z',
    module: 0,
    item: 0,
    itemId: null,
    courseId: crypto.randomUUID(),
    scope: '0'.repeat(64),
    revision: 0,
  };
  it.each<[string, object]>([
    ['one from before, which counted the lessons', { skip: 10 }],
    ['a day that is not there', { ...PLACE, at: '2026-02-30T00:00:00.000000Z' }],
    ['a place past what the database counts', { ...PLACE, item: 2 ** 31 }],
  ])('refuses a cursor that is %s', async (_, key) => {
    const res = await search(`q=topic&cursor=${encodeCursor(key)}`);
    expect(res.status).toBe(400);
    expect(ErrorBody.parse(res.body).error.details).toEqual([
      { path: 'query.cursor', message: 'This is not a cursor for this list' },
    ]);
  });

  it('refuses a cursor for a course that is not there', async () => {
    const res = await search(`q=topic&cursor=${encodeCursor(PLACE)}`);
    expect(res.status).toBe(400);
    expect(ErrorBody.parse(res.body).error.details).toEqual([
      { path: 'query.cursor', message: 'This cursor no longer points into the list' },
    ]);
  });

  it.each(['', 'q=', 'q=a', 'q=%20a%20', `q=${'a'.repeat(101)}`, 'q=topic&cursor=x'])(
    'refuses "%s"',
    async (query) => {
      expect((await search(query)).status).toBe(400);
    },
  );
});
