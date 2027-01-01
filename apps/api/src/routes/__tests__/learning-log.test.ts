import { LEARNING_LOG_KINDS, LearningLogPage } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  openWorld,
  place,
  seedTree,
  type Caller,
  type Tree,
  type World,
} from '../../__tests__/org-tree-world.js';

const LOG = '/learning-events';
const DAY = new Date('2026-12-10T09:00:00Z');

let w: World;
let tree: Tree;
let admin: Caller;
/** Holds manager over Sales, which has Leeds below it, and not Support. */
let manager: Caller;
let ada: string;
let ben: string;
let fire: string;
let privacy: string;

const keep = (userId: string, courseId: string, kind: 'started' | 'course_completed') =>
  w.db
    .insert(schema.learningEvents)
    .values({ organisationId: tree.org, userId, courseId, kind, happenedAt: DAY });
const read = async (caller: Caller, query = '') => {
  const res = await w.as(caller).get(`${LOG}${query}`).expect(200);
  return LearningLogPage.parse(res.body);
};
const names = async (caller: Caller, query = '') =>
  (await read(caller, query)).items.map(({ person }) => person.displayName).sort();

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  admin = await w.signedIn(tree.org, 'admin');
  manager = await w.signedIn(tree.org);
  await w.giveOver(tree.org, manager.id, tree.sales);
  const person = (displayName: string) =>
    seedPerson(w.db, tree.org, { displayName, status: 'active' });
  [ada, ben] = [await person('Ada'), await person('Ben')];
  await place(w.db, tree.org, tree.leeds, ada);
  await place(w.db, tree.org, tree.support, ben);
  fire = await seedCourse(w.db, tree.org, { title: 'Fire safety' });
  privacy = await seedCourse(w.db, tree.org, { title: 'Data privacy' });
  await keep(ada, fire, 'started');
  await keep(ada, privacy, 'course_completed');
  await keep(ben, fire, 'started');
});
afterAll(() => w.close());

it('reads every kind that is kept', () => {
  expect([...LEARNING_LOG_KINDS]).toEqual([...schema.LEARNING_EVENT_KINDS]);
});

describe('the learning log', () => {
  it('is found by person and by course, and read a page at a time', async () => {
    expect(await names(admin)).toEqual(['Ada', 'Ada', 'Ben']);
    expect(await names(admin, `?courseId=${fire}`)).toEqual(['Ada', 'Ben']);
    const [only, ...rest] = (await read(admin, `?personId=${ada}&kind=course_completed`)).items;
    expect(rest).toEqual([]);
    expect(only).toMatchObject({ course: { title: 'Data privacy' }, lesson: null });
    const first = await read(admin, '?limit=2');
    const next = await read(admin, `?limit=2&cursor=${first.nextCursor}`);
    expect([...first.items, ...next.items]).toEqual((await read(admin)).items);
    expect(next.nextCursor).toBeNull();
  });

  it('has only the people a manager may see, also when asked for another', async () => {
    expect(await names(manager)).toEqual(['Ada', 'Ada']);
    expect(await names(manager, `?personId=${ben}`)).toEqual([]);
  });

  it('is closed to others, and is never kept by a cache', async () => {
    const learner = await w.signedIn(tree.org);
    await w.as(learner).get(LOG).expect(403);
    const author = await w.signedIn(tree.org, 'author');
    await w.as(author).get(LOG).expect(403);
    const res = await w.as(admin).get(LOG).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it.each(['?kind=answered', '?cursor=nonsense', '?personId=ada', '?search=ada'])(
    'refuses %s',
    async (query) => {
      await w.as(admin).get(`${LOG}${query}`).expect(400);
    },
  );
});
