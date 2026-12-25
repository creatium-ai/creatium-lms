// @vitest-environment node
import type { Role } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { MATRIX } from '../../_copy/matrix';
import type { RoleCount } from '../../_state/load';
import { allowedTo, columnRoles, roleChoices } from '../shown';

const auditors = (count: number | null): RoleCount[] =>
  (['admin', 'author', 'manager', 'auditor'] as const).map((role: Role) => ({
    role,
    count: role === 'auditor' ? count : 1,
    more: false,
  }));

describe('the roles the roles page shows', () => {
  it('are the ones that can be given, when there is no auditor', () => {
    expect(roleChoices(auditors(0))).toEqual(['admin', 'author', 'manager', 'none']);
    expect(columnRoles(auditors(0))).toEqual(['manager', 'author', 'admin']);
  });

  it.each([1, null])('have the auditor, last, when %s people hold it', (count) => {
    expect(roleChoices(auditors(count))).toEqual(['admin', 'author', 'manager', 'none', 'auditor']);
    expect(columnRoles(auditors(count))).toEqual(['manager', 'author', 'admin', 'auditor']);
  });

  it('have the auditor when the address chose it', () => {
    expect(roleChoices(auditors(0), 'auditor')).toContain('auditor');
  });
});

describe('what whoever holds a role can do', () => {
  it.each([
    ['none', ['Take courses all']],
    ['author', ['Take courses all', 'Add courses all']],
    ['manager', ['Take courses all', 'See progress all', 'People, teams and roles read']],
  ] as const)('of %s has only what they can do', (role, lines) => {
    expect(allowedTo(role).map(({ label, level }) => `${label} ${level}`)).toEqual(lines);
  });

  it('is everything for an admin', () => {
    expect(allowedTo('admin')).toHaveLength(MATRIX.length);
  });
});
