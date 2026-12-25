import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  dryRunEnrolmentRule,
  findGroup,
  listMyPaths,
  listPersonCourses,
  schema,
} from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { createLogger } from '@open-lms/logger';
import { captureLogs } from '@open-lms/logger/testing';
import { groupRow, membershipsOf, seedGroup } from '../../__tests__/groups.js';
import { auditAbout } from '../../__tests__/people.js';
import { scimClient } from '../../__tests__/scim.js';

const PATCH = 'urn:ietf:params:scim:api:messages:2.0:PatchOp';
const DUE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const REFUSED = {
  status: '400',
  scimType: 'invalidValue',
  detail: 'One or more members cannot be added to this group',
};

const captured = captureLogs();
let t: OpenTestDb;
let org: string;
let client: Awaited<ReturnType<typeof scimClient>>;
let ada: string;
let bob: string;
let foreign: string;
let made = 0;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  const logger = createLogger({ service: 'api', destination: captured.stream });
  client = await scimClient(t, org, logger);
  ada = await seedPerson(t.db, org);
  bob = await seedPerson(t.db, org);
  foreign = await seedPerson(t.db, await seedOrganisation(t.db));
});

afterAll(async () => {
  await t.close();
});

const setActive = (id: string, active: boolean) =>
  client
    .call('patch', `/Users/${id}`, {
      schemas: [PATCH],
      Operations: [{ op: 'Replace', value: { active } }],
    })
    .expect(200);

/** Someone the directory made and then turned off. */
async function switchedOff(): Promise<string> {
  const userName = `off-${++made}@example.test`;
  const { body } = await client.call('post', '/Users', { userName }).expect(201);
  await setActive(body.id, false);
  return body.id as string;
}

const references = (ids: string[]) => ids.map((value) => ({ value }));
const scimHolds = (ids: string[]) => ids.map((id) => `${id} scim`).sort();
const valuesOf = (body: { members: { value: string }[] }) => body.members.map((m) => m.value);

interface Sent {
  id: string;
  displayName: string;
  members: string[];
}

/** The two requests that change a group that is there already. */
const CHANGES = {
  PUT: ({ id, displayName, members }: Sent) =>
    client.call('put', `/Groups/${id}`, { displayName, members: references(members) }),
  PATCH: ({ id, members }: Sent) =>
    client.call('patch', `/Groups/${id}`, {
      schemas: [PATCH],
      Operations: [{ op: 'Add', path: 'members', value: references(members) }],
    }),
};
const METHODS = ['PUT', 'PATCH'] as const;

async function directoryGroup() {
  const displayName = `Directory group ${++made}`;
  return { id: await seedGroup(t, org, { name: displayName, source: 'scim' }), displayName };
}

const create = (displayName: string, members: string[]) =>
  client.call('post', '/Groups', { displayName, members: references(members) });

const refusals = () => captured.lines().filter((line) => line.msg === 'SCIM members refused');

describe('a deactivated person in a group the directory sends', () => {
  it('is kept with the active members when the group is created', async () => {
    const off = await switchedOff();

    const { body } = await create('Created with one off', [ada, off, bob]).expect(201);

    expect(valuesOf(body)).toEqual([ada, bob, off].sort());
    expect(await membershipsOf(t, body.id)).toEqual(scimHolds([ada, bob, off]));
    const read = await client.call('get', `/Groups/${body.id}`).expect(200);
    expect(read.body).toEqual(body);
    const person = await client.call('get', `/Users/${off}`).expect(200);
    expect(person.body.active).toBe(false);
  });

  it('is kept when nobody else is in the new group', async () => {
    const off = await switchedOff();
    const { body } = await create('Created with only one off', [off]).expect(201);
    expect(valuesOf(body)).toEqual([off]);
  });

  it.each(METHODS)('is kept with the active members on %s', async (method) => {
    const group = await directoryGroup();
    const off = await switchedOff();

    const { body } = await CHANGES[method]({ ...group, members: [ada, off, bob] }).expect(200);

    expect(valuesOf(body)).toEqual([ada, bob, off].sort());
    expect(await membershipsOf(t, group.id)).toEqual(scimHolds([ada, bob, off]));
  });

  it.each(METHODS)('is kept when nobody else is sent on %s', async (method) => {
    const group = await directoryGroup();
    const off = await switchedOff();
    const { body } = await CHANGES[method]({ ...group, members: [off] }).expect(200);
    expect(valuesOf(body)).toEqual([off]);
  });

  it.each(METHODS)('changes nothing when the same %s is sent again', async (method) => {
    const group = await directoryGroup();
    const members = [ada, await switchedOff()];
    const first = await CHANGES[method]({ ...group, members }).expect(200);
    const records = await auditAbout(t, group.id);

    const second = await CHANGES[method]({ ...group, members }).expect(200);

    expect(second.body).toEqual(first.body);
    expect(await auditAbout(t, group.id)).toEqual(records);
    expect(records.map(({ action, details }) => ({ action, details }))).toEqual([
      { action: 'group.members_added', details: { people: '2' } },
    ]);
  });

  it('is taken out by a PATCH that removes them', async () => {
    const off = await switchedOff();
    const { body } = await create('Removed by patch', [ada, off]).expect(201);

    await client
      .call('patch', `/Groups/${body.id}`, {
        schemas: [PATCH],
        Operations: [{ op: 'Remove', path: 'members', value: references([off]) }],
      })
      .expect(200);

    expect(await membershipsOf(t, body.id)).toEqual(scimHolds([ada]));
  });

  it('is taken out by a PUT without them', async () => {
    const off = await switchedOff();
    const displayName = 'Removed by put';
    const { body } = await create(displayName, [ada, off]).expect(201);

    await CHANGES.PUT({ id: body.id, displayName, members: [ada] }).expect(200);

    expect(await membershipsOf(t, body.id)).toEqual(scimHolds([ada]));
  });
});

describe('a deactivated person sent with an id the company does not have', () => {
  const strangers = [
    { who: 'an unknown id', stranger: () => crypto.randomUUID() as string },
    { who: 'an id of another company', stranger: () => foreign },
  ];

  it.each(strangers)('is refused with $who as a whole on POST', async ({ stranger }) => {
    const off = await switchedOff();
    const refused = stranger();
    const displayName = `Never made ${++made}`;

    const { body } = await create(displayName, [ada, off, refused]).expect(400);

    expect(body).toMatchObject(REFUSED);
    const groups = await t.db.select().from(schema.groups);
    expect(groups.map((group) => group.name)).not.toContain(displayName);
  });

  it.each(METHODS.flatMap((method) => strangers.map((one) => ({ method, ...one }))))(
    'is refused with $who as a whole on $method',
    async ({ method, stranger }) => {
      const group = await directoryGroup();
      const before = await groupRow(t, group.id);
      const off = await switchedOff();
      const refused = stranger();

      const { body } = await CHANGES[method]({ ...group, members: [ada, off, refused] }).expect(
        400,
      );

      expect(body).toMatchObject(REFUSED);
      expect(await membershipsOf(t, group.id)).toEqual([]);
      expect(await groupRow(t, group.id)).toEqual(before);
      expect(await auditAbout(t, group.id)).toEqual([]);
    },
  );

  it('leaves one line in the log with the ids, and never which of them exist elsewhere', async () => {
    const group = await directoryGroup();
    const unknown = crypto.randomUUID() as string;
    const seen = refusals().length;

    await CHANGES.PATCH({ ...group, members: [ada, unknown, foreign] }).expect(400);

    const [line, ...more] = refusals().slice(seen);
    expect(more).toEqual([]);
    expect(line).toEqual({
      level: 40,
      time: expect.any(Number),
      service: 'api',
      reqId: expect.any(String),
      scimTokenId: client.tokenId,
      msg: 'SCIM members refused',
      groupId: group.id,
      people: 2,
      personIds: [unknown, foreign],
    });
  });

  it('names no more than ten ids in the log, and no group when there is none yet', async () => {
    const unknown = Array.from({ length: 12 }, () => crypto.randomUUID() as string);
    const seen = refusals().length;

    await create('Never made at all', unknown).expect(400);

    const [line] = refusals().slice(seen);
    expect(line).toMatchObject({ people: 12, personIds: unknown.slice(0, 10) });
    expect(line).not.toHaveProperty('groupId');
  });

  it('logs nothing of a member value that is not an id', async () => {
    const group = await directoryGroup();
    const seen = captured.lines().length;

    await CHANGES.PATCH({ ...group, members: [ada, 'pat@example.test'] }).expect(400);

    expect(JSON.stringify(captured.lines().slice(seen))).not.toContain('pat@example.test');
  });
});

describe('a deactivated member who is turned on again', () => {
  const coursesOf = async (userId: string) => {
    const scope = { organisationId: org, units: 'all' as const };
    return (await listPersonCourses(t.db, { scope, userId, limit: 10 }))?.items ?? [];
  };
  const pathsOf = async (userId: string) =>
    (await listMyPaths(t.db, { organisationId: org, userId }, { limit: 10 })).items;

  async function giveCourseAndPath(groupId: string) {
    const given = { organisationId: org, kind: 'group' as const, groupId, dueDays: DUE_DAYS };
    const courseId = await seedCourse(t.db, org);
    await t.db.insert(schema.enrolmentRules).values({ ...given, courseId });
    const path = { organisationId: org, title: `Path ${++made}` };
    const [{ id: pathId }] = await t.db.insert(schema.learningPaths).values(path).returning();
    const inPath = { organisationId: org, pathId, courseId: await seedCourse(t.db, org) };
    await t.db.insert(schema.learningPathCourses).values({ ...inPath, position: 0 });
    await t.db.insert(schema.learningPathAssignments).values({ ...given, pathId });
    return { courseId, pathId, pathCourseId: inPath.courseId };
  }

  it('gets the courses and paths of the group once, due from that day', async () => {
    const group = await directoryGroup();
    const { courseId, pathId, pathCourseId } = await giveCourseAndPath(group.id);
    const off = await switchedOff();
    await CHANGES.PATCH({ ...group, members: [ada, off] }).expect(200);
    expect(await coursesOf(ada)).toHaveLength(2);
    expect(await coursesOf(off)).toEqual([]);
    expect(await pathsOf(off)).toEqual([]);

    const from = Date.now();
    await setActive(off, true);
    const until = Date.now();
    await setActive(off, true);
    await CHANGES.PATCH({ ...group, members: [ada, off] }).expect(200);

    const courses = await coursesOf(off);
    expect(courses.map(({ course }) => course.id).sort()).toEqual([courseId, pathCourseId].sort());
    const paths = await pathsOf(off);
    expect(paths.map(({ id }) => id)).toEqual([pathId]);
    const dueOf = courses.find(({ course }) => course.id === courseId)?.dueAt;
    for (const due of [dueOf, paths[0].dueAt]) {
      const since = new Date(due ?? 0).getTime() - DUE_DAYS * DAY_MS;
      expect(since).toBeGreaterThanOrEqual(from);
      expect(since).toBeLessThanOrEqual(until);
    }
  });

  it('is counted in the group before that, but not among the people a course would reach', async () => {
    const group = await directoryGroup();
    const courseId = await seedCourse(t.db, org);
    const off = await switchedOff();
    await CHANGES.PATCH({ ...group, members: [ada, off] }).expect(200);
    const rule = { organisationId: org, courseId, target: { kind: 'group', groupId: group.id } };
    const reach = () =>
      dryRunEnrolmentRule(t.db, rule as Parameters<typeof dryRunEnrolmentRule>[1]);

    expect((await findGroup(t.db, org, group.id))?.memberCount).toBe(2);
    expect(await reach()).toMatchObject({ people: 1 });
    await setActive(off, true);
    expect(await reach()).toMatchObject({ people: 2 });
  });
});
