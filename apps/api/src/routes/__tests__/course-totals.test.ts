import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourseList } from '@open-lms/contracts';
import { seedOrganisation } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let author: Actor;
let colleague: Actor;
let learner: Actor;
let stranger: Actor;

beforeAll(async () => {
  w = await openWorld();
  const org = await seedOrganisation(w.db);
  [author, colleague] = [await w.actor(['author'], org), await w.actor(['author'], org)];
  learner = await w.actor([], org);
  stranger = await w.actor(['author'], await seedOrganisation(w.db));
  for (const title of ['Price talk', 'Price film', 'Fire safety']) {
    await author.call('post', '/courses', { title, category: 'Sales' });
  }
  await colleague.call('post', '/courses', { title: 'Price list' });
  await stranger.call('post', '/courses', { title: 'Price of others' });
});
afterAll(() => w.close());

const list = async (person: Actor, query: string) => {
  const res = await person.call('get', `/courses?${query}`);
  expect(res.status).toBe(200);
  return CourseList.parse(res.body);
};

describe('how many courses there are', () => {
  it('is the same on every page', async () => {
    const first = await list(author, 'limit=3&total=true');
    const rest = await list(author, `limit=3&total=true&cursor=${first.nextCursor}`);
    expect([first.items.length, first.total]).toEqual([3, 4]);
    expect([rest.items.length, rest.total, rest.nextCursor]).toEqual([1, 4, null]);
  });

  it.each([
    ['a search', 'search=price', 3],
    ['a category', 'category=sales', 3],
    ['whose they are', 'mine=true', 3],
    ['all of these', 'search=price&category=sales&mine=true&published=false&single=false', 2],
    ['nothing that is there', 'search=nowhere', 0],
  ])('is counted with %s', async (_, query, total) => {
    expect((await list(author, `limit=1&total=true&${query}`)).total).toBe(total);
  });

  it('is of the own organisation only', async () => {
    expect((await list(stranger, 'total=true')).total).toBe(1);
  });

  it('is not counted for a client that does not ask', async () => {
    expect(await list(author, '')).not.toHaveProperty('total');
  });

  it('is not told to someone who may not manage courses', async () => {
    const res = await learner.call('get', '/courses?total=true');
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('total');
  });

  it('is asked with nothing but true', async () => {
    expect((await author.call('get', '/courses?total=yes')).status).toBe(400);
  });
});
