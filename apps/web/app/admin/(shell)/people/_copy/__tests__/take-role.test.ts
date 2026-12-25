import { describe, expect, it } from 'vitest';
import { aPerson, held } from '../../../../../../test/people';
import { takeRoleQuestion } from '../take-role';

const ask = (role: Parameters<typeof takeRoleQuestion>[1], ...roles: ReturnType<typeof held>[]) =>
  takeRoleQuestion(aPerson({ displayName: 'Grace Mbeki', roles }), role);

describe('the question before a role is taken away', () => {
  it('names the person and the role', () => {
    expect(ask('admin', held('admin')).title).toBe('Take the Admin role from Grace Mbeki?');
    const unnamed = aPerson({ displayName: null, email: 'g@example.org', roles: [held('admin')] });
    expect(takeRoleQuestion(unnamed, 'admin').title).toBe(
      'Take the Admin role from g@example.org?',
    );
  });

  it.each([
    ['admin', 'run the LMS'],
    ['author', 'make or publish courses'],
    ['manager', 'see how everyone is doing'],
  ] as const)(
    'says what someone loses with the %s role, and that it can be undone',
    (role, what) => {
      expect(ask(role, held(role)).message).toBe(
        `They keep their account and courses, but can no longer ${what}. You can give the role back.`,
      );
    },
  );

  it('does not promise that they lose something their other roles still allow', () => {
    expect(ask('author', held('author'), held('admin')).message).toBe(
      'They keep their account, their courses and their other roles. You can give the role back.',
    );
  });

  it('says that a role from somewhere else as well stays', () => {
    expect(ask('author', held('author', 'manual', 'scim')).message).toBe(
      'Also given by your directory sync. Removing it here will not take it away.',
    );
  });

  it('says so when the role cannot be given back', () => {
    expect(ask('auditor', held('auditor')).message).toBe(
      'They keep their account and courses, but can no longer read the audit log. This role is no longer given to anyone new, so you cannot give it back.',
    );
    const gone = aPerson({ status: 'deactivated', roles: [held('manager')] });
    expect(takeRoleQuestion(gone, 'manager').message).toBe(
      'They keep their account and courses, but can no longer see how everyone is doing. You can give the role back once they are active again.',
    );
  });
});
