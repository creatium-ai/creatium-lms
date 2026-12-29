import { expect, it } from 'vitest';
import { JobPage, SaveJobTargets, SetJobTitle } from '../job-targets.js';
const skillId = crypto.randomUUID();
const target = { skillId, targetLevel: 3 };
it('requires a unique bounded snapshot and replacement', () => {
  const parse = (targets: unknown) => SaveJobTargets.safeParse({ targets, expected: [] }).success;
  expect(parse([])).toBe(true);
  expect(parse([target])).toBe(true);
  for (const targetLevel of [0, 6, 1.5, '3']) {
    expect(parse([{ skillId, targetLevel }])).toBe(false);
  }
  expect(parse([target, { ...target, skillId: skillId.toUpperCase() }])).toBe(false);
  expect(
    parse(Array.from({ length: 101 }, () => ({ ...target, skillId: crypto.randomUUID() }))),
  ).toBe(false);
  expect(SaveJobTargets.safeParse({ targets: [] }).success).toBe(false);
  expect(
    SetJobTitle.safeParse({ expectedJobRoleId: null, jobRoleId: null, level: 4 }).success,
  ).toBe(false);
  expect(JobPage.safeParse({ limit: 101 }).success).toBe(false);
});

it('accepts independent people and target cursors and rejects offsets', () => {
  expect(JobPage.safeParse({ cursor: 'members', targetCursor: 'skills' }).success).toBe(true);
  expect(JobPage.safeParse({ offset: 1 }).success).toBe(false);
});

it('requires the title on screen even when either title is empty', () => {
  expect(SetJobTitle.safeParse({ jobRoleId: skillId }).success).toBe(false);
  expect(SetJobTitle.safeParse({ jobRoleId: skillId, expectedJobRoleId: null }).success).toBe(true);
  expect(SetJobTitle.safeParse({ jobRoleId: null, expectedJobRoleId: skillId }).success).toBe(true);
});
