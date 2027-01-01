import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ENROLMENT_LIST_TYPE,
  EnrolmentListCheckResponse,
  EnrolmentListResponse,
  ErrorBody,
  GiveCoursesCheckResponse,
  IMPORT_CHANGED_SINCE,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const { auditEvents, courses, enrolments, users } = schema;
const PATH = '/enrolments/list';

let w: World;
let admin: Actor;
let org: string;
let ana: string;
let ben: string;
let fire: string;

beforeAll(async () => {
  w = await openWorld();
});
beforeEach(async () => {
  const [row] = await w.db.insert(schema.organisations).values({ name: 'Oak' }).returning();
  org = row.id;
  admin = await w.actor(['admin'], org);
  ana = await seedPerson(w.db, org, { email: 'ana@example.test', status: 'active' });
  ben = await seedPerson(w.db, org, { email: 'ben@example.test', status: 'active' });
  fire = await seedCourse(w.db, org, { title: 'Fire' });
});
afterAll(() => w.close());

const csv = (...lines: string[]): string => ['email,course,change', ...lines].join('\n');
const ADD = csv('ana@example.test,Fire,add');
const REMOVE = csv('ana@example.test,Fire,remove');
const send = (path: string, file: string, caller = admin) =>
  caller.upload(path, Buffer.from(file), ENROLMENT_LIST_TYPE, 'post');
const check = async (file: string) => {
  const res = await send(`${PATH}/check`, file);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return EnrolmentListCheckResponse.parse(res.body);
};
const saveAs = (seen: string | undefined, file: string, caller = admin) =>
  send(`${PATH}?seen=${seen ?? '0'.repeat(128)}`, file, caller);
const save = async (file: string) => {
  const res = await saveAs((await check(file)).seen, file);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return EnrolmentListResponse.parse(res.body);
};
const heldBy = async (userId: string) =>
  (
    await w.db
      .select()
      .from(enrolments)
      .where(and(eq(enrolments.userId, userId), eq(enrolments.courseId, fire)))
  )[0];
const byHand = (userId: string) => admin.call('put', `/courses/${fire}/enrolments/${userId}`);
const outcomes = async (file: string) => (await check(file)).rows.map(({ outcome }) => outcome);

describe('the list of another system', () => {
  it('shows what it would do, and saves nothing', async () => {
    const found = await check(csv('ana@example.test,Fire,add', 'ben@example.test,Fire,remove'));
    expect(found).toMatchObject({ format: 'csv', counts: { new: 1, gone: 1, refused: 0 } });
    expect(await heldBy(ana)).toBeUndefined();
  });

  it('gives a course, takes it away again, and each time changes nothing the second time', async () => {
    expect(await save(ADD)).toMatchObject({ given: 1, taken: 0 });
    expect(await heldBy(ana)).toMatchObject({ byHand: true, removedAt: null });
    const again = await check(ADD);
    expect(again).toMatchObject({ counts: { existing: 1 } });
    expect(again.seen).toBeUndefined();

    expect(await outcomes(REMOVE)).toEqual(['removes']);
    expect(await save(REMOVE)).toMatchObject({ given: 0, taken: 1 });
    expect((await heldBy(ana)).removedAt).not.toBeNull();
    expect(await outcomes(REMOVE)).toEqual(['gone']);
    expect((await check(REMOVE)).seen).toBeUndefined();
  });

  it('never takes away what an admin gave by hand', async () => {
    await byHand(ana);
    expect(await outcomes(REMOVE)).toEqual(['stays']);
    expect((await check(REMOVE)).seen).toBeUndefined();
  });

  it('keeps what an admin gave by hand after a list had given and lost it', async () => {
    await save(ADD);
    await save(REMOVE);
    await byHand(ana);
    expect(await outcomes(REMOVE)).toEqual(['stays']);
    expect((await heldBy(ana)).removedAt).toBeNull();
  });

  it('keeps what an admin assigned to somebody who had it from a list', async () => {
    await save(ADD);
    expect((await byHand(ana)).body).toMatchObject({ changed: false });
    expect(await outcomes(REMOVE)).toEqual(['stays']);
    await byHand(ana);
    const given = and(eq(auditEvents.targetId, ana), eq(auditEvents.action, 'enrolment.added'));
    expect(await w.db.$count(auditEvents, given)).toBe(2);
  });

  it('keeps what an admin gave to several people at once', async () => {
    await save(ADD);
    const choice = { userIds: [ana, ben], courseIds: [fire] };
    const { body } = await admin.call('post', '/enrolments/several/check', choice);
    const { seen } = GiveCoursesCheckResponse.parse(body);
    const res = await admin.call('post', '/enrolments/several', { ...choice, seen });
    expect(res).toMatchObject({ status: 200, body: { given: 1, existing: 1 } });
    expect(await outcomes(REMOVE)).toEqual(['stays']);
  });

  it('keeps what they completed', async () => {
    await save(ADD);
    const completedAt = new Date('2026-05-05T10:00:00Z');
    const { id } = await heldBy(ana);
    await w.db.update(enrolments).set({ completedAt }).where(eq(enrolments.id, id));
    await save(REMOVE);
    expect(await heldBy(ana)).toMatchObject({ id, completedAt });
  });

  it('lists a person and a course it does not know, and makes neither', async () => {
    const before = [await w.db.$count(users), await w.db.$count(courses)];
    const file = csv(
      'ana@example.test,Fire,add',
      'eve@example.test,Fire,add',
      'ben@example.test,Ice,add',
    );
    const { rows } = await check(file);
    expect(rows.flatMap(({ reason }) => reason ?? [])).toEqual([
      'unknown_person',
      'unknown_course',
    ]);
    expect(await save(file)).toMatchObject({ given: 1, leftOut: 2 });
    expect([await w.db.$count(users), await w.db.$count(courses)]).toEqual(before);
  });

  it('uses only the first of two lines about the same person and course', async () => {
    const { rows } = await check(csv('ana@example.test,Fire,add', 'ana@example.test,Fire,remove'));
    expect(rows[0]).toMatchObject({ reason: 'duplicate', otherLine: 2, line: 3 });
  });

  it('records who it gave a course and who it took one from', async () => {
    await save(ADD);
    await save(REMOVE);
    const records = await w.db
      .select({ action: auditEvents.action, details: auditEvents.details })
      .from(auditEvents)
      .where(and(eq(auditEvents.organisationId, org), eq(auditEvents.targetId, ana)));
    expect(records).toHaveLength(2);
    expect(records).toEqual(
      expect.arrayContaining([
        { action: 'enrolment.added', details: { courseId: fire, givenBy: 'list' } },
        { action: 'enrolment.removed', details: { courseId: fire } },
      ]),
    );
  });
});

describe('saving a list', () => {
  it('saves nothing when it would by now do something else', async () => {
    const file = csv('ana@example.test,Fire,add', 'ben@example.test,Fire,add');
    const { seen } = await check(file);
    await byHand(ben);
    const res = await saveAs(seen, file);
    expect(res.status).toBe(409);
    expect(ErrorBody.parse(res.body).error.details?.[0]?.path).toBe(IMPORT_CHANGED_SINCE);
    expect(await heldBy(ana)).toBeUndefined();
  });

  it('answers a save that is sent again, also one that took a course away', async () => {
    await save(ADD);
    const { seen } = await check(REMOVE);
    expect((await saveAs(seen, REMOVE)).status).toBe(200);
    const again = await saveAs(seen, REMOVE);
    expect(again).toMatchObject({ status: 200, body: { taken: 0, unchanged: 1 } });
    await byHand(ana);
    expect((await saveAs(seen, REMOVE)).status).toBe(409);
  });

  it('is only for someone who may enroll people', async () => {
    const author = await w.actor(['author'], org);
    expect((await send(`${PATH}/check`, ADD, author)).status).toBe(403);
    expect((await saveAs(undefined, ADD, author)).status).toBe(403);
  });
});
