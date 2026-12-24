// @vitest-environment node
import { ROLES } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { isGiven, roleLabel, ROLES_IN_ORDER, rolesShown } from '../roles';

const nobody = (): boolean => false;

describe('the roles people see', () => {
  it('are named Admin, Creator, Manager and Auditor, with one name for both admin roles', () => {
    expect(ROLES.map(roleLabel)).toEqual(['Admin', 'Admin', 'Creator', 'Manager', 'Auditor']);
  });

  it('stand in one order, without the role of the first setup', () => {
    expect(ROLES_IN_ORDER).toEqual(['manager', 'author', 'admin', 'auditor']);
  });

  it('can be given, except the auditor', () => {
    expect(ROLES.filter(isGiven)).toEqual(['admin', 'author', 'manager']);
  });

  it('leave out the auditor where nobody holds it', () => {
    expect(rolesShown(nobody)).toEqual(['admin', 'author', 'manager']);
  });

  it('keep the auditor where someone holds it', () => {
    expect(rolesShown((role) => role === 'auditor')).toEqual([
      'admin',
      'author',
      'manager',
      'auditor',
    ]);
  });
});
