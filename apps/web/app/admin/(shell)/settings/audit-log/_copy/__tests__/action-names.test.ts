import { AUDIT_ACTIONS } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { actionName } from '../action-names';
import { ACTION_GROUPS, GROUP_KEYS } from '../actions';

describe('the name of one action', () => {
  it.each([
    ['enrolment.added', 'Person enrolled'],
    ['enrolment.removed', 'Enrollment removed'],
    ['course.published', 'Course published'],
    ['unit.created', 'Team created'],
  ] as const)('says %s as %s', (action, name) => {
    expect(actionName(action)).toBe(name);
  });

  it('tells the actions of each group apart, in US words', () => {
    GROUP_KEYS.forEach((key) => {
      const names = ACTION_GROUPS[key].map(actionName);
      expect(new Set(names).size).toBe(names.length);
    });
    const all = AUDIT_ACTIONS.map(actionName).join('\n');
    expect(all).not.toMatch(/enrolment|organisation|cancelled|_|scim|lti/i);
  });
});
