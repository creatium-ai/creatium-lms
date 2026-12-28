import { expect, it } from 'vitest';
import { JobRoleBody, ListJobRolesQuery } from '../org-units.js';

it('accepts only a trimmed title, with no access or company fields', () => {
  expect(JobRoleBody.parse({ name: '  Analyst  ' })).toEqual({ name: 'Analyst' });
  for (const name of ['  ', 'Two\nlines', 'x'.repeat(201)]) {
    expect(JobRoleBody.safeParse({ name }).success).toBe(false);
  }
  for (const extra of [{ role: 'admin' }, { organisationId: 'other' }]) {
    expect(JobRoleBody.safeParse({ name: 'Analyst', ...extra }).success).toBe(false);
  }
});

it('bounds the number of job titles returned per page', () => {
  expect(ListJobRolesQuery.parse({}).limit).toBe(25);
  for (const limit of [0, 101]) {
    expect(ListJobRolesQuery.safeParse({ limit }).success).toBe(false);
  }
});
