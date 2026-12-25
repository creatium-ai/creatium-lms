import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Course, CourseList } from '@open-lms/contracts';
import { seedOrganisation } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let me: Actor;
let colleague: Actor;

beforeAll(async () => {
  w = await openWorld();
});

afterAll(async () => {
  await w.close();
});

beforeEach(async () => {
  const org = await seedOrganisation(w.db);
  me = await w.actor(['author'], org);
  colleague = await w.actor(['author'], org);
});

const make = async (person: Actor, title: string) =>
  Course.parse((await person.call('post', '/courses', { title })).body).id;
const list = async (person: Actor, query: string) =>
  CourseList.parse((await person.call('get', `/courses?${query}`)).body);
const idsOf = async (person: Actor, query: string) =>
  (await list(person, query)).items.map(({ id }) => id);

describe('GET /courses?mine=true', () => {
  it('lists what the caller made, for each caller', async () => {
    const theirs = await make(colleague, 'Price talk');
    const mine = await make(me, 'Price talk');
    const query = 'search=Price%20talk&published=false&mine=true';
    expect(await idsOf(me, query)).toEqual([mine]);
    expect(await idsOf(colleague, query)).toEqual([theirs]);
  });

  it('is off unless it is asked for', async () => {
    const all = [await make(colleague, 'A talk'), await make(me, 'B talk')];
    expect(await idsOf(me, '')).toEqual(all);
    expect(await idsOf(me, 'mine=false')).toEqual(all);
  });

  it('pages with a search', async () => {
    const mine: string[] = [];
    for (const title of ['Talk 1', 'Talk 2']) {
      await make(colleague, title);
      mine.push(await make(me, title));
    }
    const first = await list(me, 'mine=true&search=talk&limit=1');
    const rest = await list(me, `mine=true&search=talk&limit=1&cursor=${first.nextCursor}`);
    expect([...first.items, ...rest.items].map(({ id }) => id)).toEqual(mine);
    expect(rest.nextCursor).toBeNull();
  });

  it('counts the sample course for the person who added it only', async () => {
    const sample = Course.parse((await me.call('post', '/courses/sample')).body).id;
    expect(await idsOf(me, 'mine=true')).toEqual([sample]);
    expect(await idsOf(colleague, 'mine=true')).toEqual([]);
  });

  it('takes nobody’s id, only yes or no', async () => {
    expect((await me.call('get', `/courses?mine=${colleague.id}`)).status).toBe(400);
  });

  it('does not say who made a course', async () => {
    await make(me, 'Whose');
    const res = await colleague.call('get', '/courses');
    expect(JSON.stringify(res.body)).not.toContain(me.id);
  });
});
