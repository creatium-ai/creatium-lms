import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { registerOrgTreeRoutes } from '../org-tree.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

async function setup() {
  const organisationId = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, organisationId);
  const [job] = await t.db
    .insert(schema.jobRoles)
    .values({ organisationId, name: 'Editor' })
    .returning();
  const admin = request(
    testApp(
      (routes) => registerOrgTreeRoutes(routes, () => t.db),
      signedInAs({ ...PERSON, id, organisationId, permissions: ['org.manage'] }),
    ).app,
  );
  const assign = (userId: string) =>
    t.db.insert(schema.learnerProfiles).values({ organisationId, userId, jobRoleId: job.id });
  await assign(id);
  return { admin, organisationId, id, assign, path: '/job-roles/' + job.id, jobRoleId: job.id };
}

async function addSkills(organisationId: string, jobRoleId: string, count: number) {
  const rows = await t.db
    .insert(schema.skills)
    .values(
      Array.from({ length: count }, (_, i) => ({
        organisationId,
        name: 'Skill ' + String(i).padStart(3, '0'),
      })),
    )
    .returning();
  await t.db
    .insert(schema.roleSkillTargets)
    .values(rows.map(({ id }) => ({ organisationId, jobRoleId, skillId: id, targetLevel: 3 })));
  return rows;
}

it('continues through equal names after the previous member leaves', async () => {
  const { admin, organisationId, id, assign, path } = await setup();
  const other = await seedPerson(t.db, organisationId);
  await assign(other);
  await t.db
    .update(schema.users)
    .set({ displayName: 'Member' })
    .where(eq(schema.users.organisationId, organisationId));
  const { body } = await admin.get(path).query({ limit: 1 }).expect(200);
  const first = body.people[0].id;
  await t.db.delete(schema.learnerProfiles).where(eq(schema.learnerProfiles.userId, first));
  const next = await admin.get(path).query({ limit: 1, cursor: body.nextCursor }).expect(200);
  expect(body.nextCursor).toEqual(expect.any(String));
  expect(next.body).toMatchObject({
    people: [{ id: first === id ? other : id }],
    peopleCount: 1,
    nextCursor: null,
  });
});

it('continues the skill list after an earlier target goes away', async () => {
  const { admin, organisationId, jobRoleId, id } = await setup();
  const [first, second, third] = await addSkills(organisationId, jobRoleId, 3);
  const path = '/people/' + id + '/job-title';
  const { body } = await admin.get(path).query({ limit: 2 }).expect(200);
  expect(body.skills).toMatchObject([{ skillId: first.id }, { skillId: second.id }]);
  await t.db.delete(schema.roleSkillTargets).where(eq(schema.roleSkillTargets.skillId, first.id));
  const next = await admin.get(path).query({ limit: 2, cursor: body.nextCursor }).expect(200);
  expect(next.body).toMatchObject({ skills: [{ skillId: third.id }], nextCursor: null });
});

it('keeps the name and people usable, pages large target lists and refuses a partial save', async () => {
  const { admin, organisationId, jobRoleId, path, id } = await setup();
  const skills = await addSkills(organisationId, jobRoleId, 101);
  const { body } = await admin.get(path).expect(200);
  expect(body).toMatchObject({
    name: 'Editor',
    people: [{ id }],
    nextTargetCursor: expect.any(String),
  });
  expect(body.targets).toHaveLength(100);
  const expected = body.targets.map(({ skillId }: { skillId: string }) => ({
    skillId,
    targetLevel: 3,
  }));
  await admin
    .put(path + '/targets')
    .send({ expected, targets: [] })
    .expect(409);
  await t.db
    .delete(schema.roleSkillTargets)
    .where(eq(schema.roleSkillTargets.skillId, skills[0].id));
  const next = await admin.get(path).query({ targetCursor: body.nextTargetCursor }).expect(200);
  expect(next.body).toMatchObject({
    targets: [{ skillId: skills[100].id }],
    nextTargetCursor: null,
  });
  expect((await admin.get(path).expect(200)).body.targets).toHaveLength(100);
});

it('rejects malformed positions and offsets', async () => {
  const { admin, path, id } = await setup();
  for (const field of ['cursor', 'targetCursor']) {
    const { body } = await admin
      .get(path)
      .query({ [field]: 'bad' })
      .expect(400);
    expect(body.error.details).toMatchObject([{ path: 'query.' + field }]);
  }
  await admin.get(path + '?offset=1').expect(400);
  await admin.get('/people/' + id + '/job-title?cursor=bad').expect(400);
});
