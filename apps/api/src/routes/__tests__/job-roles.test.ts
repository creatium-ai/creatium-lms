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

it('reserves all job title operations for organization administrators', () => {
  const { api } = testApp((routes) =>
    registerOrgTreeRoutes(routes, () => {
      throw new Error('No database needed for the route list');
    }),
  );
  const jobs = api.routes.filter(({ path }) => path.startsWith('/job-roles'));
  expect(jobs.map(({ method, path }) => `${method} ${path}`).sort()).toEqual([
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
