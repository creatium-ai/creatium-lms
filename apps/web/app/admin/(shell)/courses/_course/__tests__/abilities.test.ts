import { permissionsOf } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { abilitiesOf } from '../abilities';

const NOTHING = {
  manageCourses: false,
  sendAnnouncements: false,
  readProgress: false,
  enrol: false,
  remove: false,
  readGroups: false,
  readAudit: false,
};
const EVERYTHING = {
  manageCourses: true,
  sendAnnouncements: true,
  readProgress: true,
  enrol: true,
  remove: true,
  readGroups: true,
  readAudit: true,
};

describe('what a person may do around a course', () => {
  it.each([
    ['an IT admin', ['it_admin'], EVERYTHING],
    ['an admin', ['admin'], EVERYTHING],
    ['an author, who manages courses only', ['author'], { ...NOTHING, manageCourses: true }],
    [
      'a manager, who reads progress and groups',
      ['manager'],
      { ...NOTHING, readProgress: true, readGroups: true },
    ],
    ['a person with no role', [], NOTHING],
  ])('%s', (_name, roles, expected) => {
    expect(abilitiesOf(permissionsOf(roles))).toEqual(expected);
  });

  it('offers no enrolling to someone who cannot look people up', () => {
    expect(abilitiesOf(['enrolments.manage'])).toEqual({ ...NOTHING, remove: true });
  });
});
