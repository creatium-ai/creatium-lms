import { readFileSync } from 'node:fs';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedOrganisation,
  seedEnrolment,
  seedPerson,
  seedCourse,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { registerCatalogRoutes } from '../catalog.js';

let t: OpenTestDb;
let org: string;
let course: string;
let learner: string;
let admin: string;
const on = { enabled: true, was: false };
const off = { enabled: false, was: true };
const hidden = { available: false, courses: [] };
const list = '/me/catalog';
const path = () => `/courses/${course}/catalog`;
const join = () => `${list}/${course}`;
const as = (id: string, manage = false, organisationId = org) =>
  request(
    testApp(
      (api) => registerCatalogRoutes(api, () => t.db),
      signedInAs({
        ...PERSON,
        id,
        organisationId,
        roles: manage ? ['admin'] : [],
        permissions: manage ? ['courses.manage'] : [],
      }),
    ).app,
  );
const manager = () => as(admin, true);
const save = (body: object) => manager().put(path()).send(body);

beforeAll(async () => {
  t = await openTestDb();
  const file = new URL(
    '../../../../../packages/db/provisional/course-catalog.sql',
    import.meta.url,
  );
  for (const part of readFileSync(file, 'utf8').split('--> statement-breakpoint')) {
    await t.db.execute(sql.raw(part));
  }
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
  it('starts hidden and refuses people without company course permission', async () => {
    expect((await manager().get(path())).body).toEqual({ enabled: false });
    await as(learner).put(path()).send(on).expect(403);
    await as(learner).get(path()).expect(403);
    await as(admin, true, await seedOrganisation(t.db))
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
      available: true,
      courses: [
        {
          id: course,
          title: 'Leading a conversation',
          category: null,
          description: null,
          coverPhoto: null,
        },
      ],
    });
    await save(off).expect(200);
    await as(learner).put(join()).expect(404);
  });

  it('joins only the signed-in learner and does not revoke a prior enrollment when turned off', async () => {
    await save(on).expect(200);
    const other = as(await seedPerson(t.db, org, { status: 'active' }));
    expect((await as(learner).put(join())).body).toEqual({ status: 'joined' });
    expect((await as(learner).put(join())).body).toEqual({ status: 'already_enrolled' });
    expect((await as(learner).get(list)).body).toEqual({ available: true, courses: [] });
    expect((await other.get(list)).body.courses).toHaveLength(1);
    await save(off).expect(200);
    const enrolled = await t.db
      .select()
      .from(schema.enrolments)
      .where(eq(schema.enrolments.courseId, course));
    expect(enrolled).toMatchObject([{ userId: learner, removedAt: null }]);
    await other.put(join()).expect(404);
  });

  it('never restores removed or cross-company access from the catalog', async () => {
    const row = await seedEnrolment(t.db, org);
    course = row.courseId;
    await save(on).expect(200);
    await t.db
      .update(schema.enrolments)
      .set({ removedAt: new Date() })
      .where(eq(schema.enrolments.id, row.id));
    await as(row.userId).put(join()).expect(404);
    const outsider = as(learner, false, await seedOrganisation(t.db));
    await outsider.put(join()).expect(404);
    expect((await outsider.get(list)).body).toEqual(hidden);
  });
});
