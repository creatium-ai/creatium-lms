import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseGroupMade,
  CourseGroups,
  CoursePeople,
  CourseProgress,
  ErrorBody,
  MyCourse,
  SplitPreview,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedOrganisation, seedPerson } from '@open-lms/db/testing';
import {
  openWorld,
  place,
  seedTree,
  type Caller,
  type Tree,
  type World,
} from '../../__tests__/org-tree-world.js';

let w: World;
let tree: Tree;
let admin: Caller;
/** Manages Sales, where Ada is and Bo is not. */
let manager: Caller;
let course: string;
const people: Record<string, string> = {};

async function learner(displayName: string, unit?: string): Promise<void> {
  const organisationId = tree.org;
  const userId = await seedPerson(w.db, organisationId, { displayName, status: 'active' });
  people[displayName] = userId;
  if (unit) {
    await place(w.db, organisationId, unit, userId);
  }
  await w.db.insert(schema.enrolments).values({ organisationId, userId, courseId: course });
}

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  admin = await w.signedIn(tree.org, 'admin');
  manager = await w.signedIn(tree.org);
  await w.giveOver(tree.org, manager.id, tree.sales);
  course = await seedCourse(w.db, tree.org, { title: 'Fire safety' });
  await learner('Ada', tree.sales);
  await learner('Bo', tree.support);
  await learner('Cy', tree.support);
});
afterAll(() => w.close());

const at = (rest: string) => `/courses/${course}/${rest}`;
const make = async (name: string, ...names: string[]): Promise<string> => {
  const body = { name, personIds: names.map((one) => people[one]) };
  const res = await w.as(admin).post(at('groups')).send(body);
  expect(res.status).toBe(201);
  return CourseGroupMade.parse(res.body).id;
};
const listed = async (caller: Caller) =>
  CourseGroups.parse((await w.as(caller).get(at('groups'))).body);
const refusal = (res: { status: number; body: unknown }) => {
  const { details } = ErrorBody.parse(res.body).error;
  return [res.status, details?.map(({ path }) => path)];
};

describe('the groups of a course', () => {
  let morning: string;
  let evening: string;
  let set: string;
  beforeAll(async () => {
    morning = await make('Morning class', 'Ada', 'Bo');
    evening = await make('Evening class', 'Bo', 'Cy');
    const body = { name: 'Both', groupIds: [morning, evening] };
    const res = await w.as(admin).post(at('group-sets')).send(body);
    set = CourseGroupMade.parse(res.body).id;
  });

  const learners = async (query: object, caller = admin) => {
    const path = `/progress/courses/${course}/learners`;
    const [list, file] = [
      await w.as(caller).get(path).query(query),
      await w.as(caller).get(`${path}/export`).query(query),
    ];
    if (list.status !== 200) {
      expect(file.status).toBe(list.status);
      return list.status;
    }
    const names = CourseProgress.parse(list.body).items.map(({ displayName }) => displayName);
    expect(file.text.trimEnd().split('\r\n')).toHaveLength(names.length + 1);
    return names;
  };

  it('filter its people and its file, and a set has each of them once', async () => {
    expect(await learners({ courseGroupId: morning })).toEqual(['Ada', 'Bo']);
    expect(await learners({ courseGroupSetId: set })).toEqual(['Ada', 'Bo', 'Cy']);
  });

  it('show a manager only groups with their people, and count only those', async () => {
    expect(await listed(manager)).toEqual({
      groups: [{ id: morning, name: 'Morning class', people: 1 }],
      sets: [{ id: set, name: 'Both', people: 1, groupIds: [morning] }],
    });
    expect(await learners({ courseGroupSetId: set }, manager)).toEqual(['Ada']);
    expect(await learners({ courseGroupId: evening }, manager)).toBe(404);
    for (const path of [at('groups'), at('group-split')]) {
      expect((await w.as(manager).post(path).send({})).status).toBe(403);
    }
  });

  it('of another course or another company are unknown', async () => {
    const other = await seedCourse(w.db, tree.org);
    const path = `/progress/courses/${other}/learners?courseGroupId=${morning}`;
    expect((await w.as(admin).get(path)).status).toBe(404);
    const stranger = await w.signedIn(await seedOrganisation(w.db), 'admin');
    expect((await w.as(stranger).get(at('groups'))).status).toBe(404);
    expect((await w.as(stranger).delete(at(`groups/${morning}`))).status).toBe(404);
  });

  it('are kept by name in the record of a file', async () => {
    const reader = await w.signedIn(tree.org, 'admin');
    await learners({ courseGroupSetId: set }, reader);
    const kept = (await w.db.select().from(schema.auditEvents)).filter(
      ({ actorId }) => actorId === reader.id,
    );
    expect(kept.map(({ details }) => details)).toEqual([
      { filter: 'all', rows: '3', groupSet: 'Both' },
    ]);
  });

  it('cannot be asked for together with a team', async () => {
    const path = `/progress/courses/${course}/learners`;
    const query = { courseGroupId: morning, unitId: tree.sales };
    expect((await w.as(admin).get(path).query(query)).status).toBe(400);
  });
});

describe('changing a group', () => {
  it('tells who is in it, and is refused when the name or its people moved', async () => {
    const id = await make('Night class', 'Ada');
    const query = { groupId: id, q: 'a' };
    const found = await w.as(admin).get(at('group-people')).query(query);
    expect(
      CoursePeople.parse(found.body).items.map((one) => [one.displayName, one.inGroup]),
    ).toContainEqual(['Ada', true]);
    const change = (body: object) =>
      w
        .as(admin)
        .patch(at(`groups/${id}`))
        .send(body);
    expect((await change({ add: [people.Bo] })).status).toBe(200);
    expect(refusal(await w.as(admin).delete(at(`groups/${id}?people=1`)))).toEqual([
      409,
      ['people'],
    ]);
    expect(refusal(await change({ name: 'Late', was: 'Old' }))).toEqual([409, ['name']]);
    expect(refusal(await change({ name: 'morning class' }))).toEqual([409, ['name_taken']]);
    expect(refusal(await change({ add: [admin.id] }))).toEqual([409, ['people_gone']]);
    expect((await w.as(admin).delete(at(`groups/${id}?people=2`))).status).toBe(204);
  });

  it('takes at most 500 people, each in one direction', async () => {
    const id = await make('Weekend class');
    const change = (body: object) =>
      w
        .as(admin)
        .patch(at(`groups/${id}`))
        .send(body);
    const many = Array.from({ length: 501 }, () => crypto.randomUUID());
    expect((await change({ add: many })).status).toBe(400);
    expect((await change({ add: many.slice(1), remove: many.slice(0, 1) })).status).toBe(400);
    expect((await change({ add: [people.Bo], remove: [people.Bo] })).status).toBe(400);
    expect((await change({})).status).toBe(400);
  });
});

it('splits everyone as the preview showed', async () => {
  const preview = await w.as(admin).get(at('group-split?into=2'));
  const { groups } = SplitPreview.parse(preview.body);
  expect(groups.map(({ people: all }) => all.map(({ displayName }) => displayName))).toEqual([
    ['Ada', 'Cy'],
    ['Bo'],
  ]);
  const body = {
    groups: groups.map(({ name, people: all }) => ({ name, personIds: all.map(({ id }) => id) })),
  };
  const saved = await w.as(admin).post(at('group-split')).send(body);
  expect(saved.status).toBe(201);
  expect(CourseGroups.parse(saved.body).groups).toContainEqual(
    expect.objectContaining({ name: 'Group 1', people: 2 }),
  );
  expect(refusal(await w.as(admin).get(at('group-split?into=4')))).toEqual([
    409,
    ['too_few_people'],
  ]);
});

it('tells a learner the names of their own groups and nobody in them', async () => {
  const me = await w.signedIn(tree.org);
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: tree.org, userId: me.id, courseId: course });
  const read = async () => MyCourse.parse((await w.as(me).get(`/me/courses/${course}`)).body);
  expect(await read()).not.toHaveProperty('groups');
  const body = { name: 'Study circle', personIds: [me.id] };
  await w.as(admin).post(at('groups')).send(body);
  expect((await read()).groups).toEqual(['Study circle']);
});
