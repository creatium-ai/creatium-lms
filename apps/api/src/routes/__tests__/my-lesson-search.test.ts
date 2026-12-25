import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FoundLessons } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { LINK_ITEM, PAGE_ITEM, seedInModules, seedPage } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let learner: Actor;

beforeAll(async () => {
  w = await openWorld();
  learner = await w.actor();
  const { pageId } = await seedPage(w.db, w.org, 'Ask <b>why</b> before you negotiate.');
  const lessons = Array.from({ length: 12 }, (_unused, index) => ({
    ...LINK_ITEM,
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
    expect(rest).toMatchObject({ items: [{}, {}], nextCursor: null });
  });

  it('finds nothing for someone without the course, here or in another company', async () => {
    for (const who of [await w.actor(['admin']), await w.actor([], w.otherOrg)]) {
      expect((await search('q=topic', who)).body).toEqual({ items: [], nextCursor: null });
    }
  });

  it.each(['', 'q=', 'q=a', 'q=%20a%20', `q=${'a'.repeat(101)}`, 'q=topic&cursor=x'])(
    'refuses "%s"',
    async (query) => {
      expect((await search(query)).status).toBe(400);
    },
  );
});
