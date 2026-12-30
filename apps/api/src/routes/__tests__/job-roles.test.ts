import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson } from '@open-lms/db/testing';
import request from 'supertest';
import { expect, it } from 'vitest';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { allows } from '../../http/route.js';
import { registerOrgTreeRoutes } from '../org-tree.js';

it('requires the previous title and reports a stale rename as a conflict', async () => {
  const t = await openTestDb();
  try {
    const organisationId = await seedOrganisation(t.db);
    const id = await seedPerson(t.db, organisationId);
    const [job] = await t.db
      .insert(schema.jobRoles)
      .values({ organisationId, name: 'Senior  Writer' })
      .returning();
    const { app } = testApp(
      (routes) => registerOrgTreeRoutes(routes, () => t.db),
      signedInAs({ ...PERSON, id, organisationId, permissions: ['org.manage'] }),
    );
    const rename = () => request(app).patch(`/job-roles/${job.id}`);
    await rename().send({ name: 'Author' }).expect(400);
    const expectedName = job.name;
    await rename().send({ name: 'Editor', expectedName }).expect(200);
    const { body } = await rename().send({ name: 'Author', expectedName }).expect(409);
    expect(body.error.details).toEqual([expect.objectContaining({ path: 'body.expectedName' })]);
  } finally {
    await t.close();
  }
});

it('deletes a title nobody has, and says how many people keep another', async () => {
  const t = await openTestDb();
  try {
    const organisationId = await seedOrganisation(t.db);
    const id = await seedPerson(t.db, organisationId);
    const [held, free, synced] = await t.db
      .insert(schema.jobRoles)
      .values([
        { organisationId, name: 'Held' },
        { organisationId, name: 'Free' },
        { organisationId, name: 'Synced', source: 'hr' },
      ])
      .returning();
    await t.db
      .insert(schema.learnerProfiles)
      .values({ organisationId, userId: id, jobRoleId: held.id });
    const { app } = testApp(
      (routes) => registerOrgTreeRoutes(routes, () => t.db),
      signedInAs({ ...PERSON, id, organisationId, permissions: ['org.manage'] }),
    );
    const remove = (job: string) => request(app).delete(`/job-roles/${job}`);
    const { body } = await remove(held.id).expect(409);
    expect(body.error.details).toEqual([{ path: 'people', message: 'People who have it: 1' }]);
    expect((await remove(synced.id).expect(409)).body.error.details).toBeUndefined();
    await remove(free.id).expect(204);
    await remove(free.id).expect(404);
  } finally {
    await t.close();
  }
});

it('reserves all job title operations for organization administrators', () => {
  const { api } = testApp((routes) =>
    registerOrgTreeRoutes(routes, () => {
      throw new Error('No database needed for the route list');
    }),
  );
  const jobs = api.routes.filter(({ path }) => path.startsWith('/job-roles'));
  expect(jobs.map(({ method, path }) => `${method} ${path}`).sort()).toEqual([
    'delete /job-roles/:id',
    'get /job-roles',
    'get /job-roles/:id',
    'patch /job-roles/:id',
    'post /job-roles',
    'put /job-roles/:id/targets',
  ]);
  for (const { access } of jobs) {
    expect(allows(access, PERSON)).toBe(false);
    expect(allows(access, { ...PERSON, permissions: ['roles.manage'] })).toBe(false);
    expect(allows(access, { ...PERSON, permissions: ['org.manage'] })).toBe(true);
  }
});
