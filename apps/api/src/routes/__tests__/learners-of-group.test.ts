import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourseProgress, ErrorBody } from '@open-lms/contracts';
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

const NOBODY = '99999999-9999-4999-8999-999999999999';
const PAST = new Date('2026-01-10T00:00:00Z');

let w: World;
let tree: Tree;
let admin: Caller;
/** Holds manager over Sales, which has Leeds and Sales South below it, and not Support. */
let manager: Caller;
let course: string;
/** Ada, Bo and Cy, of whom the manager may see Ada and Bo. */
let march: string;

async function group(name: string, org = tree.org): Promise<string> {
  const [made] = await w.db.insert(schema.groups).values({ organisationId: org, name }).returning();
  return made.id;
}

interface Place {
  units?: string[];
  group?: string;
  late?: boolean;
}
async function learner(displayName: string, { units = [], group: groupId, late }: Place) {
  const organisationId = tree.org;
  const userId = await seedPerson(w.db, organisationId, { displayName, status: 'active' });
  for (const unit of units) {
    await place(w.db, organisationId, unit, userId);
  }
  if (groupId) {
    await w.db.insert(schema.groupMembers).values({ organisationId, groupId, userId });
  }
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId, userId, courseId: course, dueAt: late ? PAST : null });
}

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  admin = await w.signedIn(tree.org, 'admin');
  manager = await w.signedIn(tree.org);
  await w.giveOver(tree.org, manager.id, tree.sales);
  course = await seedCourse(w.db, tree.org, { title: 'Fire safety' });
  march = await group('March class');
  await learner('Ada', { units: [tree.leeds], group: march, late: true });
  await learner('Bo', { units: [tree.sales, tree.south], group: march });
  await learner('Cy', { units: [tree.support], group: march, late: true });
  await learner('Dee', { units: [tree.leeds] });
  await learner('Eve', {});
});
afterAll(() => w.close());

type Query = Record<string, string>;
const PATHS = {
  list: () => `/progress/courses/${course}/learners`,
  file: () => `/progress/courses/${course}/learners/export`,
};
const ask = (which: keyof typeof PATHS, query: Query, caller = admin) =>
  w.as(caller).get(PATHS[which]()).query(query);

/** The names in the list and in the file, which have to be the same people. */
async function names(query: Query, caller = admin): Promise<(string | null)[]> {
  const [list, file] = [await ask('list', query, caller), await ask('file', query, caller)];
  expect([list.status, file.status]).toEqual([200, 200]);
  const found = CourseProgress.parse(list.body).items.map(({ displayName }) => displayName);
  const lines = file.text.trimEnd().split('\r\n').slice(1);
  expect(lines.map((line) => line.split('","')[0].slice(1))).toEqual(found);
  return found;
}
async function refusals(query: Query, caller = admin) {
  const answers = [await ask('list', query, caller), await ask('file', query, caller)];
  return answers.map(({ status, body }) => [status, ErrorBody.parse(body).error.message]);
}
const twice = <T>(one: T): [T, T] => [one, one];

describe('the learners of a course in one team', () => {
  it('are its people and those of the teams below it, in the list and in the file', async () => {
    expect(await names({ unitId: tree.sales })).toEqual(['Ada', 'Bo', 'Dee']);
    expect(await names({ unitId: tree.south })).toEqual(['Bo']);
    expect(await names({ unitId: tree.sales, status: 'late' })).toEqual(['Ada']);
  });

  it('are for a manager those of their own teams, and another team is like an unknown one', async () => {
    expect(await names({ unitId: tree.leeds }, manager)).toEqual(['Ada', 'Dee']);
    const unknown = await refusals({ unitId: NOBODY }, manager);
    expect(unknown).toEqual(twice([404, 'There is no such unit']));
    expect(await refusals({ unitId: tree.support }, manager)).toEqual(unknown);
  });
});

describe('the learners of a course in one group', () => {
  it('are the people of the group, in the list and in the file', async () => {
    expect(await names({ groupId: march })).toEqual(['Ada', 'Bo', 'Cy']);
    expect(await names({ groupId: march, status: 'late' })).toEqual(['Ada', 'Cy']);
    expect(await names({ groupId: await group('Empty') })).toEqual([]);
  });

  it('are for the whole company’s manager and an auditor too, who read groups today', async () => {
    for (const role of ['manager', 'auditor'] as const) {
      const reader = await w.signedIn(tree.org, role);
      expect(await names({ groupId: march }, reader)).toEqual(['Ada', 'Bo', 'Cy']);
    }
  });

  it('are not for a manager of some teams, who sees no group', async () => {
    const unknown = twice([404, 'There is no such group']);
    expect(await refusals({ groupId: march }, manager)).toEqual(unknown);
    expect(await refusals({ groupId: NOBODY }, manager)).toEqual(unknown);
  });

  it('is unknown once the group is deleted, and when it is another organization’s', async () => {
    const gone = await group('Gone');
    await w.db.delete(schema.groups).where(eq(schema.groups.id, gone));
    const theirs = await group('Theirs', await seedOrganisation(w.db));
    const unknown = twice([404, 'There is no such group']);
    expect(await refusals({ groupId: gone })).toEqual(unknown);
    expect(await refusals({ groupId: theirs })).toEqual(unknown);
  });
});

it('takes a team or a group, not both', async () => {
  for (const which of ['list', 'file'] as const) {
    const res = await ask(which, { unitId: tree.sales, groupId: march });
    const { code, details } = ErrorBody.parse(res.body).error;
    expect([res.status, code]).toEqual([400, 'validation_failed']);
    expect(details).toEqual([
      { path: 'query.groupId', message: 'Choose a team or a group, not both' },
    ]);
  }
});

it('records which team or group a file was for, by its id only', async () => {
  const recorded = async (query: Query) => {
    const mine = and(
      eq(schema.auditEvents.action, 'course.learners_exported'),
      eq(schema.auditEvents.actorId, reader.id),
    );
    const before = (await w.db.select().from(schema.auditEvents).where(mine)).length;
    await ask('file', query, reader);
    const after = await w.db.select().from(schema.auditEvents).where(mine);
    return after.length > before ? after.map(({ details }) => details) : null;
  };
  let reader = await w.signedIn(tree.org, 'admin');
  expect(await recorded({ unitId: tree.sales })).toEqual([
    { filter: 'all', rows: '3', unitId: tree.sales },
  ]);
  reader = await w.signedIn(tree.org, 'admin');
  expect(await recorded({ groupId: march, status: 'late' })).toEqual([
    { filter: 'late', rows: '2', groupId: march },
  ]);
  expect(await recorded({ groupId: NOBODY })).toBeNull();
});
