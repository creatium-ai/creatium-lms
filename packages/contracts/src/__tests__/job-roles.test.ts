import { expect, it } from 'vitest';
import { JobRoleBody, ListJobRolesQuery, RenameJobRoleBody } from '../org-units.js';

it('accepts only a trimmed title, with no access or company fields', () => {
  expect(JobRoleBody.parse({ name: '  Analyst  ' })).toEqual({ name: 'Analyst' });
  const withJoiner = 'क्\u200dष';
  expect(JobRoleBody.parse({ name: withJoiner }).name).toBe(withJoiner);
  for (const name of ['  ', 'Two\nlines', 'x'.repeat(201)]) {
    expect(JobRoleBody.safeParse({ name }).success).toBe(false);
  }
  for (const extra of [{ role: 'admin' }, { organisationId: 'other' }]) {
    expect(JobRoleBody.safeParse({ name: 'Analyst', ...extra }).success).toBe(false);
  }
});

it('requires the last name seen only when renaming a title', () => {
  const rename = { name: 'Editor', expectedName: 'Senior  Writer' };
  expect(RenameJobRoleBody.parse(rename)).toEqual(rename);
  expect(RenameJobRoleBody.safeParse({ name: 'Editor' }).success).toBe(false);
  expect(RenameJobRoleBody.safeParse({ ...rename, expectedName: ' ' }).success).toBe(false);
  expect(JobRoleBody.safeParse(rename).success).toBe(false);
});

it.each(['\u200b', '\u200d', '\u2800', '\u200b \u2800', '\ud800'])(
  'rejects a title with no visible characters while allowing it as the last name seen (%j)',
  (name) => {
    expect(JobRoleBody.safeParse({ name }).success).toBe(false);
    expect(RenameJobRoleBody.safeParse({ name, expectedName: 'Analyst' }).success).toBe(false);
    expect(RenameJobRoleBody.safeParse({ name: 'Analyst', expectedName: name }).success).toBe(true);
  },
);

it('bounds the number of job titles returned per page', () => {
  expect(ListJobRolesQuery.parse({}).limit).toBe(25);
  for (const limit of [0, 101]) {
    expect(ListJobRolesQuery.safeParse({ limit }).success).toBe(false);
  }
});
