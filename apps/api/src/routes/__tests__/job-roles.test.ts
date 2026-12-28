import { expect, it } from 'vitest';
import { PERSON, testApp } from '../../__tests__/test-app.js';
import { allows } from '../../http/route.js';
import { registerOrgTreeRoutes } from '../org-tree.js';

it('reserves all job title operations for organization administrators', () => {
  const { api } = testApp((routes) =>
    registerOrgTreeRoutes(routes, () => {
      throw new Error('No database needed for the route list');
    }),
  );
  const jobs = api.routes.filter(({ path }) => path.startsWith('/job-roles'));
  expect(jobs.map(({ method, path }) => `${method} ${path}`).sort()).toEqual([
    'get /job-roles',
    'patch /job-roles/:id',
    'post /job-roles',
  ]);
  for (const { access } of jobs) {
    expect(allows(access, PERSON)).toBe(false);
    expect(allows(access, { ...PERSON, permissions: ['roles.manage'] })).toBe(false);
    expect(allows(access, { ...PERSON, permissions: ['org.manage'] })).toBe(true);
  }
});
