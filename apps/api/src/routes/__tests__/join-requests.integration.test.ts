import { permissionsOf } from '@open-lms/contracts';
import { schema, tellOfRequests } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { createApp } from '../../app.js';

let t: OpenTestDb;
let org: string;
let course: string;
let admin: string;
let ada: string;
let ben: string;

const as = (id: string, role = 'learner', organisationId = org) =>
  request(
    createApp({
      db: t.db,
      authenticate: signedInAs({
        ...PERSON,
        id,
        organisationId,
        roles: [role],
        permissions: permissionsOf([role]),
      }),
    }),
  );
const manager = () => as(admin, 'admin');
const rulesPath = () => `/courses/${course}/join-rules`;
const requestsPath = () => `/courses/${course}/join-requests`;
const mine = () => `/me/catalog/${course}`;
const START = { askFirst: false, places: null };
const setRules = (rules: object, was: object = START) =>
  manager()
    .put(rulesPath())
    .send({ ...rules, was });
const requests = async () => (await manager().get(requestsPath()).expect(200)).body;
const answer = (body: object) => manager().post(`${requestsPath()}/answer`).send(body);
const join = async (id: string) => (await as(id).put(mine()).expect(200)).body.status;
const offerTo = async (id: string) => (await as(id).get('/me/catalog')).body.items[0];

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  const person = () => seedPerson(t.db, org, { status: 'active' });
  [admin, ada, ben] = [await person(), await person(), await person()];
  await t.db
    .insert(schema.roleAssignments)
    .values({ organisationId: org, userId: admin, role: 'admin' });
  course = await seedCourse(t.db, org, { title: 'Leading a conversation' });
  await manager().put(`/courses/${course}/catalog`).send({ enabled: true, was: false }).expect(200);
});

describe('how people join a course', () => {
  it('changes nothing for a course until it is set', async () => {
    const now = { ...START, offered: true, taken: 0 };
    expect((await manager().get(rulesPath()).expect(200)).body).toEqual(now);
    expect(await offerTo(ada)).not.toHaveProperty('join');
    expect(await join(ada)).toBe('joined');
    await as(ada).delete(mine()).expect(200, { status: 'already_enrolled' });
  });

  it('keeps the newer change of two', async () => {
    await setRules({ askFirst: true, places: 5 }).expect(200);
    const late = await setRules({ askFirst: false, places: 9 }).expect(409);
    expect(late.body.error.code).toBe('conflict');
    expect((await manager().get(rulesPath())).body).toMatchObject({ askFirst: true, places: 5 });
  });

  it('refuses a number that is none, other people and other companies', async () => {
    for (const places of [0, -1, 1.5, 100_001, '3']) {
      await setRules({ askFirst: false, places }).expect(400);
    }
    for (const role of ['learner', 'manager', 'author']) {
      await as(ada, role).get(requestsPath()).expect(403);
      await as(ada, role).get(rulesPath()).expect(403);
    }
    const other = await seedOrganisation(t.db);
    await as(admin, 'admin', other).get(requestsPath()).expect(404);
    await as(admin, 'admin', other).get(rulesPath()).expect(404);
  });
});

describe('requests', () => {
  beforeEach(() => setRules({ askFirst: true, places: 1 }).expect(200));

  it('come from people with the code too, who need it again after taking one back', async () => {
    const edit = { enabled: false, was: true, code: { until: null, listed: true } };
    const saved = await manager().put(`/courses/${course}/catalog`).send(edit).expect(200);
    const typed = { code: saved.body.code.text };
    await as(ada).put(mine()).expect(404);
    const asked = await as(ada).post('/me/catalog/code').send(typed).expect(200);
    expect(asked.body).toEqual({ status: 'requested', courseId: course });
    expect((await requests()).requests.total).toBe(1);
    const offer = async () =>
      (await as(ada).get('/me/catalog?codes=true').expect(200)).body.items[0];
    expect(await offer()).toMatchObject({ join: 'requested' });
    expect(await offer()).not.toHaveProperty('needsCode');
    await as(ada).delete(mine()).expect(200, { status: 'taken_back', needsCode: true });
    expect(await offer()).toMatchObject({ needsCode: true });
  });

  it('go to the admin, and the course to who is approved', async () => {
    expect(await offerTo(ada)).toHaveProperty('join', 'ask');
    expect([await join(ada), await join(ben)]).toEqual(['requested', 'requested']);
    expect(await offerTo(ada)).toHaveProperty('join', 'requested');
    const seen = await requests();
    expect(seen.requests.people.map(({ userId }: { userId: string }) => userId)).toEqual([
      ada,
      ben,
    ]);
    const ids = seen.requests.people.map(({ id }: { id: string }) => id);
    await answer({ ids, from: 'requests', approve: true }).expect(200, {
      enrolled: 1,
      waitlisted: 1,
      declined: 0,
      gone: 0,
    });
    expect(await offerTo(ben)).toHaveProperty('join', 'waitlisted');
    expect(await requests()).toMatchObject({ taken: 1, waitlist: { total: 1 } });
  });

  it('are shown to who may answer, without opening each course', async () => {
    const asked = (id: string, role: string, company = org) =>
      as(id, role, company).get('/courses/join-requests');
    await asked(admin, 'admin').expect(200, { courses: [], more: 0 });
    await join(ada);
    await join(ben);
    const title = 'Leading a conversation';
    await asked(admin, 'admin').expect(200, {
      courses: [{ id: course, title, requests: 2 }],
      more: 0,
    });
    for (const role of ['learner', 'manager', 'author']) {
      await asked(ada, role).expect(403);
    }
    const other = await seedOrganisation(t.db);
    await asked(admin, 'admin', other).expect(200, { courses: [], more: 0 });
  });

  it('are where the message about them leads, for who may answer', async () => {
    await join(ada);
    await tellOfRequests(t.db, { courseId: course, organisationId: org }, ['admin']);
    const first = async (role: string) =>
      (await as(admin, role).get('/me/notifications').expect(200)).body.items[0];
    expect(await first('admin')).toMatchObject({ requestsOf: course });
    expect(await first('learner')).not.toHaveProperty('requestsOf');
  });

  it('can be taken back, and say what is possible then', async () => {
    await join(ada);
    await as(ada).delete(mine()).expect(200, { status: 'taken_back', join: 'ask' });
    expect((await requests()).requests.total).toBe(0);
  });

  it('are declined with a short reason, which does not go with approving', async () => {
    await join(ada);
    const [{ id }] = (await requests()).requests.people;
    const body = { ids: [id], from: 'requests', approve: false };
    await answer({ ...body, approve: true, reason: 'Yes' }).expect(400);
    await answer({ ...body, reason: 'x'.repeat(161) }).expect(400);
    await answer({ ...body, ids: [] }).expect(400);
    await answer({ ...body, reason: 'Next month.' }).expect(200);
    const inbox = (await as(ada).get('/me/notifications').expect(200)).body.items;
    expect(inbox[0].message).toContain('Next month.');
  });

  it('are answered only by who still is an admin', async () => {
    await join(ada);
    const [{ id }] = (await requests()).requests.people;
    await t.db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.userId, admin));
    await answer({ ids: [id], from: 'requests', approve: true }).expect(403);
  });
});

describe('a place that gets free', () => {
  beforeEach(async () => {
    await setRules({ askFirst: false, places: 1 }).expect(200);
    await join(ada);
    expect(await join(ben)).toBe('waitlisted');
  });
  const isIn = async (id: string) => (await offerTo(id)) === undefined;

  it('goes at once to who waits when somebody is removed', async () => {
    await manager().delete(`/courses/${course}/enrolments/${ada}`).expect(200);
    expect(await isIn(ben)).toBe(true);
  });

  it('is not needed for who an admin enrolls on purpose', async () => {
    const cleo = await seedPerson(t.db, org, { status: 'active' });
    await manager().put(`/courses/${course}/enrolments/${cleo}`).send({}).expect(200);
    expect(await requests()).toMatchObject({ places: 1, taken: 2, waitlist: { total: 1 } });
  });
});
