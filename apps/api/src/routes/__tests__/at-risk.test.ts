import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AtRiskList } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import {
  openWorld,
  place,
  seedTree,
  type Caller,
  type Tree,
  type World,
} from '../../__tests__/org-tree-world.js';

const DAY_MS = 86_400_000;
const PATH = '/progress/at-risk';

let w: World;
let tree: Tree;
let admin: Caller;
/** Holds manager over Sales only, and is behind in the same course. */
let manager: Caller;
let learner: Caller;
let courseId: string;

const dayFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);

async function behind(userId: string, unit: string) {
  await place(w.db, tree.org, unit, userId);
  await w.db.insert(schema.enrolments).values({
    organisationId: tree.org,
    userId,
    courseId,
    dueAt: dayFromNow(5),
    createdAt: dayFromNow(-20),
  });
}
const person = (displayName: string) =>
  seedPerson(w.db, tree.org, { displayName, status: 'active' });

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  admin = await w.signedIn(tree.org, 'admin');
  manager = await w.signedIn(tree.org);
  learner = await w.signedIn(tree.org);
  await w.giveOver(tree.org, manager.id, tree.sales);
  courseId = await seedCourse(w.db, tree.org, { title: 'Fire safety' });
  await behind(await person('Lee'), tree.leeds);
  await behind(await person('Sam'), tree.support);
  await behind(manager.id, tree.sales);
});
afterAll(() => w.close());

async function listFor(by: Caller, query: Record<string, string> = {}) {
  const res = await w.as(by).get(PATH).query(query).expect(200);
  return AtRiskList.parse(res.body);
}
const namesFor = async (by: Caller, query: Record<string, string> = {}) =>
  (await listFor(by, query)).items.map(({ displayName }) => displayName);

describe('GET /progress/at-risk', () => {
  it('says why beside each name', async () => {
    const { items, unit } = await listFor(admin);
    expect(unit).toBeNull();
    const lee = items.find(({ displayName }) => displayName === 'Lee');
    expect(lee).toMatchObject({ course: { id: courseId, title: 'Fire safety' } });
    expect(lee?.reasons).toEqual([
      { kind: 'not_started', days: 20 },
      { kind: 'little_done', percent: 0, daysLeft: 5 },
    ]);
  });

  it('gives a manager of a team their people only, and never themselves', async () => {
    expect(await namesFor(manager)).toEqual(['Lee']);
    expect((await listFor(admin)).items.map(({ userId }) => userId)).toContain(manager.id);
  });

  it('narrows to one team, and names it', async () => {
    const query = { unit: tree.support };
    expect(await namesFor(admin, query)).toEqual(['Sam']);
    expect((await listFor(admin, query)).unit).toEqual({ id: tree.support, name: 'Support' });
    await w.as(manager).get(PATH).query(query).expect(404);
  });

  it('is closed to a learner', async () => {
    await w.as(learner).get(PATH).expect(403);
  });

  it('goes on from its cursor and refuses another', async () => {
    const first = await listFor(admin, { limit: '2' });
    const rest = await listFor(admin, { limit: '2', cursor: first.nextCursor ?? '' });
    const ids = [...first.items, ...rest.items].map(({ enrolmentId }) => enrolmentId);
    expect(new Set(ids).size).toBe(3);
    expect(rest.nextCursor).toBeNull();
    await w.as(admin).get(PATH).query({ cursor: 'abc' }).expect(400);
  });
});
