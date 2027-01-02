import { randomUUID } from 'node:crypto';
import { MyCalendar } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedCourse, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { registerCompanyCalendarRoutes } from '../my-calendar.js';

const EVENTS = '/calendar-events';
const DAY = { startsAt: '2035-01-07T00:00:00.000Z', endsAt: '2035-01-08T00:00:00.000Z' };
const GIVEN = {
  ...{ title: 'Town hall', allDay: true, ...DAY, timeZone: 'Europe/Berlin' },
  ...{ place: 'Hall A', link: null, note: null, audience: { kind: 'everyone' } },
};

let t: OpenTestDb;
let org: string;
let admin: Principal;
let author: Principal;
let learner: Principal;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'it_admin');
  author = await seedPrincipal(t, org, 'author');
  learner = await seedPrincipal(t, org, 'learner');
});

const as = (who: Principal) =>
  request(
    testApp((api) => {
      registerCompanyCalendarRoutes(api, () => t.db);
    }, signedInAs(who)).app,
  );
const create = (more: object = {}, who = admin) =>
  as(who)
    .post(EVENTS)
    .send({ ...GIVEN, id: randomUUID(), ...more });
const change = (id: string, more: object, who = admin) =>
  as(who)
    .put(`${EVENTS}/${id}`)
    .send({ ...GIVEN, ...more });
const list = async (who: Principal, when = '') =>
  (await as(who).get(`${EVENTS}${when}`).expect(200)).body.items;
const mine = async (who: Principal) =>
  MyCalendar.parse((await as(who).get('/me/calendar').expect(200)).body).items;
const paths = ({ body }: request.Response): string[] =>
  (body.error.details ?? []).map(({ path }: { path: string }) => path);

describe('the events of a company', () => {
  it('are made, listed, changed and deleted', async () => {
    const { body: made } = await create().expect(201);
    expect(made).toEqual({ ...GIVEN, id: expect.any(String), revision: 0 });
    expect(await list(admin)).toEqual([made]);
    expect(await list(admin, '?when=past')).toEqual([]);
    const { body } = await change(made.id, { title: 'All hands', revision: 0 }).expect(200);
    expect(body).toMatchObject({ title: 'All hands', revision: 1 });
    await as(admin).delete(`${EVENTS}/${made.id}?revision=1`).expect(204);
    expect(await list(admin)).toEqual([]);
  });

  it('tell the second of two people that the first was there', async () => {
    const { body: made } = await create().expect(201);
    await change(made.id, { title: 'First', revision: 0 }).expect(200);
    const late = await change(made.id, { title: 'Second', revision: 0 }).expect(409);
    expect(paths(late)).toEqual(['body.revision']);
    await as(admin).delete(`${EVENTS}/${made.id}?revision=0`).expect(409);
  });

  it('name the part that is gone', async () => {
    const audience = { kind: 'chosen', groupIds: [randomUUID()], unitIds: [] };
    expect(paths(await create({ audience }).expect(409))).toEqual(['body.audience']);
  });

  it('are planned by an author for the people of a course alone', async () => {
    await create({}, author).expect(403);
    const courseId = await seedCourse(t.db, org, { title: 'Fire safety' });
    await create().expect(201);
    const { body } = await create({ audience: { kind: 'course', courseId } }, author).expect(201);
    expect(body.audience).toEqual({
      kind: 'course',
      course: { id: courseId, name: 'Fire safety' },
    });
    expect(await list(author)).toEqual([body]);
    expect(await list(admin)).toHaveLength(2);
  });

  it('are planned by nobody else', async () => {
    await create({}, learner).expect(403);
    await as(learner).get(EVENTS).expect(403);
  });
});

describe('a calendar of ones own', () => {
  it('has due dates and events in one list, in order, and nothing about who it is for', async () => {
    const courseId = await seedCourse(t.db, org, { title: 'Fire safety' });
    const dueAt = new Date('2035-01-07T23:59:59.999Z');
    const enrolled = { organisationId: org, userId: learner.id, courseId, dueAt, byHand: true };
    await t.db.insert(schema.enrolments).values(enrolled);
    await create({
      ...{ title: 'Later', allDay: false },
      ...{ startsAt: '2035-01-09T10:00:00Z', endsAt: '2035-01-09T11:00:00Z' },
    }).expect(201);
    await create({ startsAt: '2035-01-05T00:00:00Z', endsAt: '2035-01-06T00:00:00Z' }).expect(201);
    const items = await mine(learner);
    expect(items.map(({ kind, title }) => [kind, title])).toEqual([
      ['event', 'Town hall'],
      ['due', 'Fire safety'],
      ['event', 'Later'],
    ]);
    expect(items[1]).toEqual({
      ...{ kind: 'due', id: courseId, title: 'Fire safety' },
      day: '2035-01-07',
    });
    expect(Object.keys(items[0])).not.toContain('audience');
    expect((await mine(admin)).map(({ title }) => title)).toEqual(['Town hall', 'Later']);
  });
});
