import * as contracts from '@open-lms/contracts';
import { ErrorBody, permissionsOf, type Role } from '@open-lms/contracts';
import * as db from '@open-lms/db';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { createLogger } from '@open-lms/logger';
import { captureLogs } from '@open-lms/logger/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PERSON } from '../../__tests__/test-app.js';
import { createApp } from '../../app.js';

const JOIN = '/me/catalog/code';
const LISTED = { until: null, listed: true };
const WRONG = 'ABCD2345';
const TRIES = 10;

let t: OpenTestDb;
let org: string;
let course: string;
let admin: string;
let learner: string;
/** Who asks now. One app for a test, because the tries are counted in it. */
let caller: { id: string; organisationId: string; roles: Role[] };
let app: ReturnType<typeof createApp>;
let logs: ReturnType<typeof captureLogs>;

const as = (id: string, role: Role = 'learner', organisationId = org) => {
  caller = { id, organisationId, roles: [role] };
  return request(app);
};
const settings = () => `/courses/${course}/catalog`;
const turnOn = async (code: object = LISTED) => {
  const edit = { enabled: false, was: false, code };
  const { body } = await as(admin, 'admin').put(settings()).send(edit).expect(200);
  return body.code.text as string;
};
const join = (id: string, code: string, courseId?: string) =>
  as(id).post(JOIN).send({ code, courseId });
const person = (organisationId = org) => seedPerson(t.db, organisationId, { status: 'active' });

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  [admin, learner] = [await person(), await person()];
  course = await seedCourse(t.db, org, { title: 'Leading a conversation' });
  logs = captureLogs();
  app = createApp({
    db: t.db,
    logger: createLogger({ service: 'api', destination: logs.stream }),
    authenticate: async () => ({
      ...PERSON,
      ...caller,
      permissions: permissionsOf(caller.roles),
    }),
  });
});

describe('the code of a course', () => {
  it('is read and made by who may enroll people, and by nobody else', async () => {
    const code = await turnOn();
    expect((await as(admin, 'admin').get(settings())).body).toEqual({
      enabled: false,
      code: { ...LISTED, text: code },
    });
    for (const role of ['learner', 'author', 'auditor'] as const) {
      const other = await person();
      const read = await as(other, role).get(settings());
      const made = await as(other, role).post(`${settings()}/code`).send({ was: code });
      expect([read.status, made.status]).toEqual([403, 403]);
      expect(read.text + made.text).not.toContain(code);
    }
    const list = await as(learner).get('/me/catalog?codes=true').expect(200);
    expect(list.body).toMatchObject({ hasCodes: true, items: [{ id: course, needsCode: true }] });
    // A web app from before codes reads the answer strictly, so it gets what it knows.
    const before = await as(learner).get('/me/catalog').expect(200);
    expect(before.body).toEqual({ items: [], nextCursor: null });
    expect(list.text).not.toContain(code);
  });

  it('is asked for behind the link of its course, which has no name while it is not listed', async () => {
    const other = await seedCourse(t.db, org);
    const link = async (id: string, courseId = course) =>
      (await as(id).get('/me/catalog').query({ codes: 'true', courseId }).expect(200)).body;
    await turnOn({ until: null, listed: false });
    expect(await link(learner)).toEqual({ items: [], nextCursor: null, hasCodes: true });
    // The company has a code, and not for this one.
    expect(await link(learner, other)).toEqual({ items: [], nextCursor: null });
    const removed = await person();
    await t.db.insert(schema.enrolments).values({
      organisationId: org,
      courseId: course,
      userId: removed,
      removedAt: new Date(),
    });
    expect(await link(removed)).toEqual({ items: [], nextCursor: null });
  });

  it('refuses a last day that is over and a code beside a course for anyone', async () => {
    const put = (body: object) =>
      as(admin, 'admin')
        .put(settings())
        .send({ was: false, ...body });
    const over = { until: '2020-01-01T23:59:59.000Z', listed: true };
    const past = await put({ enabled: false, code: over }).expect(400);
    expect(past.body.error.details).toMatchObject([{ path: 'body.code.until' }]);
    await put({ enabled: true, code: LISTED }).expect(400);
    await turnOn();
    await put({ enabled: true }).expect(409);
  });

  it('is replaced once, and then the old one opens nothing', async () => {
    const was = await turnOn();
    const renew = () => as(admin, 'admin').post(`${settings()}/code`).send({ was });
    const { body } = await renew().expect(200);
    await renew().expect(409);
    await join(learner, was).expect(404);
    await join(learner, body.code.text).expect(200);
    await as(admin, 'admin', await seedOrganisation(t.db))
      .post(`${settings()}/code`)
      .send({ was: body.code.text })
      .expect(404);
  });
});

describe('joining with a code', () => {
  it('enrolls once for two presses, and is in the audit log without the code', async () => {
    const code = await turnOn();
    const press = () => join(learner, `${code.slice(0, 4)} ${code.slice(4)}`.toLowerCase(), course);
    const answers = await Promise.all([press(), press()]);
    expect(answers.map(({ body }) => body.status).sort()).toEqual(['already_enrolled', 'joined']);
    expect(answers[0].body.courseId).toBe(course);
    const rows = await t.db
      .select()
      .from(schema.enrolments)
      .where(eq(schema.enrolments.courseId, course));
    expect(rows).toMatchObject([{ userId: learner, removedAt: null }]);
    const events = await t.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.organisationId, org));
    expect(events.map(({ action }) => action).sort()).toEqual([
      'course.updated',
      'enrolment.added',
    ]);
    await join(learner, WRONG).expect(404);
    const said = JSON.stringify([events, logs.lines()]);
    expect(said).not.toContain(code);
    expect(said.toUpperCase()).not.toContain(WRONG);
    expect(logs.lines().length).toBeGreaterThan(0);
  });

  it('gives one answer for no such course, a wrong code and a course not for them', async () => {
    const code = await turnOn();
    const elsewhere = await seedOrganisation(t.db);
    const stranger = await person(elsewhere);
    const removed = await person();
    await t.db.insert(schema.enrolments).values({
      organisationId: org,
      courseId: course,
      userId: removed,
      removedAt: new Date(),
    });
    const other = await seedCourse(t.db, org);
    const answers = [
      await join(learner, WRONG),
      await join(learner, 'not a code'),
      await join(learner, code, other),
      await join(removed, code),
      await as(stranger, 'learner', elsewhere).post(JOIN).send({ code }),
    ];
    await t.db
      .update(schema.courses)
      .set({ published: false })
      .where(eq(schema.courses.id, course));
    answers.push(await join(learner, code));
    const told = answers.map(({ status, body }) => {
      const { code: kind, message } = ErrorBody.parse(body).error;
      return [status, kind, message];
    });
    expect(new Set(told.map((each) => JSON.stringify(each))).size).toBe(1);
    expect(told[0]?.slice(0, 2)).toEqual([404, 'not_found']);
  });

  it('stops a person after ten wrong codes, also with the right one', async () => {
    const code = await turnOn();
    const answers = await Promise.all(
      Array.from({ length: TRIES + 2 }, () => join(learner, WRONG)),
    );
    const count = (status: number) => answers.filter((answer) => answer.status === status).length;
    expect([count(404), count(429)]).toEqual([TRIES, 2]);
    const late = await join(learner, code).expect(429);
    expect(Number(late.headers['retry-after'])).toBeGreaterThan(0);
    await join(await person(), code).expect(200);
  });

  it('counts no right code, for a person or for the company', async () => {
    const code = await turnOn();
    for (let time = 0; time < TRIES + 5; time += 1) {
      await join(learner, code).expect(200);
    }
    await join(learner, WRONG).expect(404);
  });

  it('stops a company after two hundred wrong codes, and no other company', async () => {
    const code = await turnOn();
    for (let each = 0; each < 20; each += 1) {
      const id = crypto.randomUUID();
      await Promise.all(Array.from({ length: TRIES }, () => join(id, WRONG).expect(404)));
    }
    await join(learner, code).expect(429);
    const elsewhere = await seedOrganisation(t.db);
    await as(await person(elsewhere), 'learner', elsewhere)
      .post(JOIN)
      .send({ code })
      .expect(404);
  });
});

it('makes codes of the same letters in the database package and in the contracts', () => {
  const { JOIN_CODE_LENGTH, JOIN_CODE_LETTERS } = contracts;
  expect([db.JOIN_CODE_LENGTH, db.JOIN_CODE_LETTERS]).toEqual([
    JOIN_CODE_LENGTH,
    JOIN_CODE_LETTERS,
  ]);
});
