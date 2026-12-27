import { schema } from '@open-lms/db';
import {
  openCertificateTestDb,
  seedEnrolment,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
  type SeededEnrolment,
} from '@open-lms/db/testing';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { registerCourseCertificateRoutes } from '../course-certificates.js';

const off = { enabled: false };
const yearly = { enabled: true, validForMonths: 12 };
const lifetime = { enabled: true, validForMonths: null };
let t: OpenTestDb;
let who: SeededEnrolment;
let admin: string;

beforeAll(async () => {
  t = await openCertificateTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  const organisationId = await seedOrganisation(t.db);
  who = await seedEnrolment(t.db, organisationId, { title: 'Presenting to a team' });
  admin = await seedPerson(t.db, organisationId, { status: 'active' });
});

const as = (id: string, organisationId = who.organisationId, manage = false) =>
  request(
    testApp(
      (api) => registerCourseCertificateRoutes(api, () => t.db),
      signedInAs({
        ...PERSON,
        id,
        organisationId,
        roles: manage ? ['admin'] : [],
        permissions: manage ? ['courses.manage'] : [],
      }),
    ).app,
  );
const path = () => `/courses/${who.courseId}/certificate-settings`;
const manager = () => as(admin, who.organisationId, true);
const change = (settings: object, was: object = off) =>
  manager().put(path()).send({ settings, was });
const setName = () =>
  t.db
    .update(schema.users)
    .set({ displayName: 'Amelia Rose' })
    .where(eq(schema.users.id, who.userId));

async function finish() {
  await t.db
    .update(schema.enrolments)
    .set({ completedAt: new Date('2024-01-31T22:00:00Z') })
    .where(eq(schema.enrolments.id, who.id));
  const { rows } = await t.db.execute<{ id: string }>(
    sql`select id from course_certificates where enrolment_id = ${who.id}`,
  );
  expect(rows).toHaveLength(1);
  return `/me/certificates/${rows[0].id}`;
}

describe('certificate policy and the private award', () => {
  it('shows off initially and only audits an effective change', async () => {
    expect((await manager().get(path())).body).toEqual(off);
    expect((await change(yearly)).body).toEqual(yearly);
    expect((await change(yearly)).body).toEqual(yearly);
    expect((await manager().get(path())).body).toEqual(yearly);
    const events = await t.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.organisationId, who.organisationId));
    expect(events).toMatchObject([
      {
        action: 'course.updated',
        actorId: admin,
        targetId: who.courseId,
        details: { changed: ['certificates'] },
      },
    ]);
  });

  it('refuses a stale change and allows the author to turn awards off', async () => {
    await change(yearly).expect(200);
    await change(lifetime).expect(409);
    await change(off, yearly).expect(200);
    expect((await manager().get(path())).body).toEqual(off);
    await t.db
      .update(schema.enrolments)
      .set({ completedAt: new Date() })
      .where(eq(schema.enrolments.id, who.id));
    const { rows } = await t.db.execute(
      sql`select id from course_certificates where enrolment_id = ${who.id}`,
    );
    expect(rows).toEqual([]);
  });

  it.each([0, -1, 1.5, 121, '12'])('rejects a term of %s', async (validForMonths) => {
    await change({ enabled: true, validForMonths }).expect(400);
    expect((await manager().get(path())).body).toEqual(off);
  });

  it('requires course management in this organisation and hides a deleted course', async () => {
    const learner = as(who.userId);
    await learner.get(path()).expect(403);
    await learner.put(path()).send({ settings: yearly, was: off }).expect(403);
    const other = as(admin, await seedOrganisation(t.db), true);
    await other.get(path()).expect(404);
    await other.put(path()).send({ settings: yearly, was: off }).expect(404);
    await t.db
      .update(schema.courses)
      .set({ deletedAt: new Date(), published: false })
      .where(eq(schema.courses.id, who.courseId));
    await manager().get(path()).expect(404);
    await change(lifetime).expect(404);
  });

  it('protects pending awards and returns only the learner’s own snapshot', async () => {
    await change(yearly).expect(200);
    const url = await finish();
    await as(who.userId).get(url).expect(404);
    await setName();
    await change(lifetime, yearly).expect(200);
    await manager().get(url).expect(404);
    await as(who.userId, await seedOrganisation(t.db))
      .get(url)
      .expect(404);
    const result = await as(who.userId).get(url).expect(200);
    expect(result.body).toEqual({
      company: expect.any(String),
      course: 'Presenting to a team',
      recipient: 'Amelia Rose',
      completedOn: '2024-01-31',
      expiresOn: '2025-01-31',
      status: 'expired',
    });
  });

  it('keeps a lifetime certificate valid after the course switch is turned off', async () => {
    await setName();
    await change(lifetime).expect(200);
    const url = await finish();
    await change(off, lifetime).expect(200);
    expect((await as(who.userId).get(url)).body).toMatchObject({
      expiresOn: null,
      status: 'valid',
    });
  });
});
