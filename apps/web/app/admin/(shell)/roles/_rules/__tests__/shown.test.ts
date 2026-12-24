// @vitest-environment node
import type { Role } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import type { RoleCount } from '../../_state/load';
import { columnRoles, tabRoles } from '../shown';

const auditors = (count: number | null): RoleCount[] =>
  (['admin', 'author', 'manager', 'auditor'] as const).map((role: Role) => ({
    role,
    count: role === 'auditor' ? count : 1,
    more: false,
  }));

describe('the roles the roles page shows', () => {
  it('are the ones that can be given, when there is no auditor', () => {
    expect(tabRoles(auditors(0))).toEqual(['admin', 'author', 'manager']);
    expect(columnRoles(auditors(0))).toEqual(['manager', 'author', 'admin']);
  });

  it.each([1, null])('have the auditor, last, when %s people hold it', (count) => {
    expect(tabRoles(auditors(count))).toEqual(['admin', 'author', 'manager', 'auditor']);
    expect(columnRoles(auditors(count))).toEqual(['manager', 'author', 'admin', 'auditor']);
  });

  it('have a tab for the auditor when the address chose it', () => {
    expect(tabRoles(auditors(0), 'auditor')).toContain('auditor');
  });
});
