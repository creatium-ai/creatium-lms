import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { registerOrgTreeRoutes } from '../org-tree.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

async function setup(source = 'manual') {
  const organisationId = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, organisationId);
  const [job] = await t.db
    .insert(schema.jobRoles)
    .values({ organisationId, name: 'Editor', source })
    .returning();
  const [skill] = await t.db
    .insert(schema.skills)
    .values({ organisationId, name: 'Writing' })
    .returning();
  const client = (manage: boolean) =>
    request(
      testApp(
        (routes) => registerOrgTreeRoutes(routes, () => t.db),
        signedInAs({ ...PERSON, id, organisationId, permissions: manage ? ['org.manage'] : [] }),
      ).app,
    );
  const path = '/job-roles/' + job.id;
  return {
    organisationId,
    id,
    job,
    skill,
    client,
    path,
    targets: path + '/targets',
    person: '/people/' + id + '/job-title',
  };
}

it('rejects missing access and foreign ids on either side', async () => {
  const a = await setup();
  const b = await setup();
  const admin = a.client(true);
  const body = { expected: [], targets: [{ skillId: b.skill.id, targetLevel: 3 }] };
  await a.client(false).get(a.person).expect(403);
  await a.client(false).get(a.path).expect(403);
  await a.client(false).put(a.targets).send(body).expect(403);
  await a.client(false).put(a.person).send({ jobRoleId: null }).expect(403);
  await admin.get(b.path).expect(404);
  await admin.get(b.person).expect(404);
  await admin.put(b.targets).send(body).expect(404);
  await admin.put(a.targets).send(body).expect(404);
  await admin.put(a.targets).send({ expected: body.targets, targets: [] }).expect(404);
  await admin.put(a.person).send({ jobRoleId: b.job.id }).expect(404);
  await admin.put(b.person).send({ jobRoleId: a.job.id }).expect(404);
  await admin.get(a.path + '?limit=101').expect(400);
});

it('allows synced targets but protects both ends of a synced assignment', async () => {
  const a = await setup('hr');
  const admin = a.client(true);
  await admin.put(a.person).send({ jobRoleId: a.job.id }).expect(409);
  await t.db
    .insert(schema.learnerProfiles)
    .values({ userId: a.id, organisationId: a.organisationId, jobRoleId: a.job.id });
  await admin.put(a.person).send({ jobRoleId: null }).expect(409);
  const targets = [{ skillId: a.skill.id, targetLevel: 3 }];
  await admin.put(a.targets).send({ expected: [], targets }).expect(200);
  const stale = await admin.put(a.targets).send({ expected: [], targets: [] }).expect(409);
  expect(stale.body.error.details[0].path).toBe('body.expected');
  expect((await admin.get(a.person).expect(200)).body).toMatchObject({
    title: { manual: false },
    skills: [{ level: null, target: 3 }],
  });
  await admin.put(a.targets).send({ expected: targets, targets: [] }).expect(200);
  expect((await admin.get(a.path).expect(200)).body.targets).toEqual([]);
});
