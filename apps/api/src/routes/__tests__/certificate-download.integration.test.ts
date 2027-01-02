import { randomUUID } from 'node:crypto';
import { AttemptProgress, LaunchResponse } from '@open-lms/contracts';
import { markComplete, schema, takeBackMark } from '@open-lms/db';
import {
  deactivate,
  openTestDb,
  seedEnrolment,
  seedOrganisation,
  seedPerson,
  unnamed,
  type OpenTestDb,
  type SeededEnrolment,
} from '@open-lms/db/testing';
import { eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { ApiError } from '../../errors.js';
import type { Api } from '../../http/route.js';
import { registerCertificateDownloadRoutes } from '../certificate-download.js';
import { registerCourseCertificateRoutes } from '../course-certificates.js';
import { registerLearningRoutes } from '../learning.js';
import { registerMyTimeZoneRoute } from '../my-time-zone.js';

let t: OpenTestDb;
let who: SeededEnrolment;
let admin: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  const organisationId = await seedOrganisation(t.db);
  who = await seedEnrolment(t.db, organisationId, { title: 'Listening and feedback' });
  admin = await seedPerson(t.db, organisationId, { status: 'active' });
});

function register(api: Api) {
  const db = () => t.db;
  registerLearningRoutes(api, db, () => {
    throw new Error('Unexpected tool launch');
  });
  registerCourseCertificateRoutes(api, db);
  registerCertificateDownloadRoutes(api, db);
  registerMyTimeZoneRoute(api, db);
}

function as(id = who.userId, organisationId = who.organisationId) {
  const auth = signedInAs({
    ...PERSON,
    id,
    organisationId,
    roles: id === admin ? ['admin'] : [],
    permissions: id === admin ? ['courses.manage'] : [],
  });
  return request(testApp(register, auth).app);
}
const course = () => `/me/courses/${who.courseId}`;
const lookup = () => `${course()}/certificate`;
const download = (id: string) => `/me/certificates/${id}/download`;

const name = (displayName = 'Amelia Rose') =>
  t.db.update(schema.users).set({ displayName }).where(eq(schema.users.id, who.userId));

async function enable(validForMonths: number | null = null) {
  await as(admin)
    .put(`/courses/${who.courseId}/certificate-settings`)
    .send({ was: { enabled: false }, settings: { enabled: true, validForMonths } })
    .expect(200);
}

async function launch() {
  const response = await as().post(`${course()}/launch`).expect(200);
  return LaunchResponse.parse(response.body).attempt.attemptId;
}

async function complete(id: string) {
  const response = await as().post(`/me/attempts/${id}/complete`).expect(200);
  return AttemptProgress.parse(response.body).completedAt;
}

async function awards() {
  const { rows } = await t.db.execute<{ id: string; shared: boolean }>(
    sql`select id, shared from course_certificates where enrolment_id = ${who.id}`,
  );
  return rows;
}

const logo = () =>
  sharp({ create: { width: 120, height: 40, channels: 3, background: '#7B2CBF' } })
    .webp()
    .toBuffer();

async function earn() {
  await name();
  await enable();
  await complete(await launch());
  return (await awards())[0].id;
}

describe('private course certificate', () => {
  it('keeps the switch off by default and never awards retroactively on a retry', async () => {
    await name();
    const attemptId = await launch();
    expect(await complete(attemptId)).toBeTruthy();
    await enable();
    await complete(attemptId);
    expect(await awards()).toEqual([]);
    await as().get(lookup()).expect(404);
  });

  it('records one private snapshot and renders its PDF after a real completion and retry', async () => {
    await name();
    await enable(12);
    const attemptId = await launch();
    await as().get(lookup()).expect(404);
    const finished = await complete(attemptId);
    expect(finished).toBeTruthy();
    expect(await complete(attemptId)).toBe(finished);
    const rows = await awards();
    expect(rows).toEqual([{ id: expect.any(String), shared: false }]);
    await name('Amelia Green');
    await t.db
      .update(schema.courses)
      .set({ title: 'Changed' })
      .where(eq(schema.courses.id, who.courseId));
    const reply = await as().get(lookup()).expect(200);
    expect(reply.body).toEqual({
      certificateId: rows[0].id,
      course: 'Listening and feedback',
      recipient: 'Amelia Rose',
      completedOn: finished?.slice(0, 10),
      expiresOn: expect.any(String),
      company: expect.any(String),
      status: 'valid',
    });
    const file = await as().get(download(rows[0].id)).expect(200);
    expect(file.headers).toMatchObject({
      'cache-control': 'private, no-store',
      'content-type': 'application/pdf',
      'content-disposition': 'attachment; filename=certificate.pdf',
      'x-content-type-options': 'nosniff',
    });
    expect(Buffer.isBuffer(file.body)).toBe(true);
    expect(file.body.toString('ascii', 0, 5)).toBe('%PDF-');
    expect(await awards()).toEqual(rows);
  });

  it('prints the company logo and color, and leaves out a logo that cannot be read', async () => {
    const url = download(await earn());
    const { organisationId } = who;
    const hasPicture = async () => {
      const { body } = await as().get(url).expect(200);
      expect((body as Buffer).toString('ascii', 0, 5)).toBe('%PDF-');
      return (body as Buffer).includes('/Subtype /Image');
    };
    expect(await hasPicture()).toBe(false);
    await t.db
      .insert(schema.brandLooks)
      .values({ organisationId, mainColor: '#7B2CBF', accentColor: '#F3D28B' });
    await t.db
      .insert(schema.brandLogos)
      .values({ organisationId, contentType: 'image/webp', bytes: await logo() });
    expect(await hasPicture()).toBe(true);
    await t.db.update(schema.brandLogos).set({ bytes: Buffer.from('broken') });
    expect(await hasPicture()).toBe(false);
  });

  it('gives no file to another account, company, manager or signed-out visitor', async () => {
    const url = download(await earn());
    const other = await seedOrganisation(t.db);
    const peer = await seedPerson(t.db, who.organisationId, { status: 'active' });
    const unknown = await as().get(download(randomUUID())).expect(404);
    for (const caller of [as(admin), as(peer), as(who.userId, other)]) {
      await caller.get(lookup()).expect(404);
      const result = await caller.get(url).expect(404);
      expect(result.body.error.code).toBe(unknown.body.error.code);
      expect(result.headers['content-disposition']).toBeUndefined();
    }
    const guest = testApp(register, () =>
      Promise.reject(new ApiError('unauthenticated', 'Sign in')),
    );
    await request(guest.app).get(url).expect(401);
  });

  it('waits for a usable name and checks withdrawal again when downloading', async () => {
    await enable();
    await complete(await launch());
    const url = download((await awards())[0].id);
    await as().get(lookup()).expect(404);
    await as().get(url).expect(404);
    await name();
    await as().get(url).expect(200);
    await t.db.execute(
      sql`update course_certificates set withdrawn_at = now() where enrolment_id = ${who.id}`,
    );
    await as().get(url).expect(404);
    await as().get(lookup()).expect(404);
  });

  it('gives an award its name later when the two were saved in the same moment', async () => {
    const id = await earn();
    // What is left when neither transaction saw the other.
    await t.db.execute(
      sql`update course_certificates set recipient = null, issued_at = null where id = ${id}`,
    );
    const reply = await as().get(lookup()).expect(200);
    expect(reply.body).toMatchObject({ certificateId: id, recipient: 'Amelia Rose' });
    await as().get(download(id)).expect(200);
  });

  it.each([
    ['02:00 in India', 'Asia/Calcutta', '2026-01-01T20:30:00Z', '2026-01-02', '2 January 2026'],
    [
      '20:00 in New York',
      'America/New_York',
      '2026-01-02T01:00:00Z',
      '2026-01-01',
      '1 January 2026',
    ],
  ])(
    'shows the own day of the learner on the page and in the PDF: %s',
    async (_when, timeZone, finished, completedOn, printed) => {
      await name();
      await enable();
      await as().put('/me/time-zone').send({ timeZone }).expect(200);
      await t.db
        .update(schema.enrolments)
        .set({ completedAt: new Date(finished) })
        .where(eq(schema.enrolments.id, who.id));
      // Somebody who looks from another zone, and the learner after a journey, read the same day.
      await as(admin).put('/me/time-zone').send({ timeZone: 'Pacific/Auckland' }).expect(200);
      for (const next of [timeZone, 'Pacific/Auckland']) {
        await as().put('/me/time-zone').send({ timeZone: next }).expect(200);
        const { body } = await as().get(lookup()).expect(200);
        expect(body).toMatchObject({ completedOn });
        const file = await as().get(download(body.certificateId)).expect(200);
        expect((file.body as Buffer).toString('latin1')).toContain(`(Completed ${printed})`);
      }
    },
  );

  it.each([
    ['UTC without a zone', null, '2020-02-29T00:00:00.000Z'],
    ['New York', 'America/New_York', '2020-02-29T05:00:00.000Z'],
    ['India', 'Asia/Kolkata', '2020-02-28T18:30:00.000Z'],
  ])(
    'expires the same award on both reads and denies its PDF at midnight in %s',
    async (_where, timeZone, midnight) => {
      await t.db.update(schema.users).set({ timeZone }).where(eq(schema.users.id, who.userId));
      await name();
      await enable(1);
      const actor = unnamed(who.organisationId);
      await markComplete(t.db, actor, { ...who, day: '2020-01-31', reason: 'Completed in class' });
      const [{ id }] = await awards();
      const details = `/me/certificates/${id}`;
      const url = download(id);
      const snapshot = async () => {
        const { rows } = await t.db.execute(
          sql`select id, expires_on::text, withdrawn_at is not null as withdrawn
            from course_certificates where enrolment_id = ${who.id}`,
        );
        return rows;
      };
      const dates = { completedOn: '2020-01-31', expiresOn: '2020-02-29' };
      const issued = { id, expires_on: dates.expiresOn, withdrawn: false };
      expect(await snapshot()).toEqual([issued]);
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        const cases = [
          [Date.parse(midnight) - 1, 'valid', 200],
          [Date.parse(midnight), 'expired', 404],
        ] as const;
        for (const [instant, status, pdf] of cases) {
          vi.setSystemTime(new Date(instant));
          const courseAward = await as().get(lookup()).expect(200);
          expect(courseAward.body).toMatchObject({ ...dates, certificateId: id, status });
          const byId = await as().get(details).expect(200);
          expect(byId.body).toMatchObject({ ...dates, status });
          await as().get(url).expect(pdf);
          expect(await snapshot()).toEqual([issued]);
        }
      } finally {
        vi.useRealTimers();
      }
      await takeBackMark(t.db, actor, who);
      expect((await as().get(details).expect(200)).body).toMatchObject({
        ...dates,
        status: 'withdrawn',
      });
      expect(await snapshot()).toEqual([{ ...issued, withdrawn: true }]);
      await as().get(lookup()).expect(404);
      await as().get(url).expect(404);
    },
  );

  it('denies a deactivated account even with an old session and known award ID', async () => {
    const url = download(await earn());
    await deactivate(t.db, who.userId);
    await as().get(url).expect(404);
    await as().get(lookup()).expect(404);
  });

  it('stays with its owner after their access to the course ends', async () => {
    const url = download(await earn());
    await t.db
      .update(schema.enrolments)
      .set({ endsAt: new Date(Date.now() - 1000) })
      .where(eq(schema.enrolments.id, who.id));
    await as().get(lookup()).expect(200);
    await as().get(url).expect(200);
  });

  it('refuses an old link after the enrolment is removed', async () => {
    const url = download(await earn());
    await t.db
      .update(schema.enrolments)
      .set({ removedAt: new Date() })
      .where(eq(schema.enrolments.id, who.id));
    await as().get(url).expect(404);
  });
});
