import { permissionsOf } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedOrganisation,
  seedEnrolment,
  seedPerson,
  seedCourse,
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
let learner: string;
let admin: string;
const on = { enabled: true, was: false };
const off = { enabled: false, was: true };
const hidden = { items: [], nextCursor: null };
const list = '/me/catalog';
const path = () => `/courses/${course}/catalog`;
const join = () => `${list}/${course}`;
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
const manager = (organisationId = org) => as(admin, 'admin', organisationId);
const save = (body: object) => manager().put(path()).send(body);

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedPerson(t.db, org, { status: 'active' });
  learner = await seedPerson(t.db, org, { status: 'active' });
  course = await seedCourse(t.db, org, { title: 'Leading a conversation' });
});

describe('catalog settings', () => {
  it('includes the menu flag in /me only while a course is listed', async () => {
    const me = async () => (await as(learner).get('/me').expect(200)).body;
    const flag = 'hasCatalog';
    expect(await me()).not.toHaveProperty(flag);
    await save(on).expect(200);
    expect(await me()).toHaveProperty(flag, true);
    await save(off).expect(200);
    expect(await me()).not.toHaveProperty(flag);
  });

  it('starts hidden and refuses people without enrollment permission', async () => {
    expect((await manager().get(path())).body).toEqual({ enabled: false });
    await as(learner).put(path()).send(on).expect(403);
    await as(learner).get(path()).expect(403);
    const author = as(learner, 'author');
    await author.get(path()).expect(403);
    await author.put(path()).send(on).expect(403);
    await manager(await seedOrganisation(t.db))
      .put(path())
      .send(on)
      .expect(404);
    await save({ ...on, userId: admin }).expect(400);
    expect((await as(learner).get(list)).body).toEqual(hidden);
    await as(learner).put(join()).expect(404);
  });

  it('audits an effective change once, keeps drafts hidden and shows them on publication', async () => {
    await t.db
      .update(schema.courses)
      .set({ published: false })
      .where(eq(schema.courses.id, course));
    await save(on).expect(200);
    await save(on).expect(200);
    const entries = await t.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.organisationId, org));
    expect(entries).toMatchObject([
      {
        actorId: admin,
        targetId: course,
        action: 'course.updated',
        details: { changed: ['catalog'] },
      },
    ]);
    expect((await as(learner).get(list)).body).toEqual(hidden);
    await t.db.update(schema.courses).set({ published: true }).where(eq(schema.courses.id, course));
    expect((await as(learner).get(list)).body).toEqual({
      nextCursor: null,
      items: [
        {
          id: course,
          title: 'Leading a conversation',
          category: null,
          coverPhoto: null,
          coverVersion: null,
        },
      ],
    });
    await save(off).expect(200);
    await as(learner).put(join()).expect(404);
  });

  it('joins only the signed-in learner and does not revoke a prior enrollment when turned off', async () => {
    await save(on).expect(200);
    const other = as(await seedPerson(t.db, org, { status: 'active' }));
    const press = () => as(learner).put(join()).expect(200);
    const results = await Promise.all([press(), press()]);
    expect(results.map(({ body }) => body.status).sort()).toEqual(['already_enrolled', 'joined']);
    const mine = await as(learner).get('/me/courses').expect(200);
    expect(mine.body.items).toMatchObject([{ course: { id: course } }]);
    expect((await as(learner).get(list)).body).toEqual(hidden);
    expect((await other.get(list)).body.items).toHaveLength(1);
    await save(off).expect(200);
    const enrolled = await t.db
      .select()
      .from(schema.enrolments)
      .where(eq(schema.enrolments.courseId, course));
    expect(enrolled).toMatchObject([{ userId: learner, removedAt: null }]);
    await other.put(join()).expect(404);
  });

  it('shows the uploaded picture of a course exactly while it is offered or their own', async () => {
    const picture = `/me/courses/${course}/picture`;
    const version = '00000000-0000-4000-8000-0000000000c1';
    await t.db.insert(schema.coursePictures).values({
      courseId: course,
      organisationId: org,
      version,
      contentType: 'image/webp',
      bytes: Buffer.from('a picture'),
    });
    await t.db
      .update(schema.courses)
      .set({ coverVersion: version })
      .where(eq(schema.courses.id, course));
    await as(learner).get(picture).expect(404);
    await save(on).expect(200);
    expect((await as(learner).get(list)).body.items).toMatchObject([{ coverVersion: version }]);
    expect((await as(learner).get(picture).expect(200)).body).toMatchObject({ version });
    const elsewhere = await seedOrganisation(t.db);
    const stranger = await seedPerson(t.db, elsewhere, { status: 'active' });
    await as(stranger, 'learner', elsewhere).get(picture).expect(404);
    await as(learner).put(join()).expect(200);
    await save(off).expect(200);
    await as(learner).get(picture).expect(200);
    await as(await seedPerson(t.db, org, { status: 'active' }))
      .get(picture)
      .expect(404);
  });

  it('answers for the one course of a link, and only while the person can join it', async () => {
    const other = await seedCourse(t.db, org, { title: 'Another course' });
    await manager().put(`/courses/${other}/catalog`).send(on).expect(200);
    const link = (id: string) => as(id).get(list).query({ codes: 'true', courseId: course });
    expect((await link(learner).expect(200)).body).toEqual(hidden);
    await save(on).expect(200);
    expect((await as(learner).get(list)).body.items).toHaveLength(2);
    expect((await link(learner)).body).toMatchObject({ items: [{ id: course }], nextCursor: null });
    const rules = { askFirst: true, places: null, was: { askFirst: false, places: null } };
    await manager().put(`/courses/${course}/join-rules`).send(rules).expect(200);
    expect((await link(learner)).body.items).toMatchObject([{ id: course, join: 'ask' }]);
    await t.db
      .insert(schema.enrolments)
      .values({ organisationId: org, courseId: course, userId: learner });
    expect((await link(learner)).body).toEqual(hidden);
    await as(learner).get(list).query({ courseId: 'not-an-id' }).expect(400);
  });

  it('never restores removed or cross-company access from the catalog', async () => {
    const row = await seedEnrolment(t.db, org);
    course = row.courseId;
    await save(on).expect(200);
    await manager().delete(`/courses/${course}/enrolments/${row.userId}`).expect(200);
    expect((await as(row.userId).get(list)).body.items).toEqual([]);
    await as(row.userId).put(join()).expect(404);
    expect((await as(learner).get(list)).body.items).toMatchObject([{ id: course }]);
    const elsewhere = await seedOrganisation(t.db);
    const outsiderId = await seedPerson(t.db, elsewhere, { status: 'active' });
    const outsider = as(outsiderId, 'learner', elsewhere);
    await outsider.put(join()).expect(404);
    expect((await outsider.get(list)).body).toEqual(hidden);
    const theirs = await t.db
      .select()
      .from(schema.enrolments)
      .where(eq(schema.enrolments.userId, outsiderId));
    expect(theirs).toEqual([]);
  });
});
