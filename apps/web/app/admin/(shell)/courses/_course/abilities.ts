import { SENDS_ANNOUNCEMENTS } from '@open-lms/contracts';

/** What the person looking may do around a course. It only decides what is offered: the API decides. */
export interface Abilities {
  /** See who is enrolled and how far they are. An author cannot. */
  readProgress: boolean;
  manageCourses: boolean;
  /** Also send an announcement as a notification. An author cannot. */
  sendAnnouncements: boolean;
  /** Choosing people means searching for them, so this needs both permissions. */
  enrol: boolean;
  /** Take the course from a person, a group or a team, and see which groups and teams have it. */
  remove: boolean;
  /** Find groups by name. A manager of some teams cannot. */
  readGroups: boolean;
  readAudit: boolean;
}

export function abilitiesOf(permissions: readonly string[]): Abilities {
  const readPeople = permissions.includes('people.read');
  const manage = permissions.includes('enrolments.manage');
  return {
    manageCourses: permissions.includes('courses.manage'),
    sendAnnouncements: SENDS_ANNOUNCEMENTS.every((one) => permissions.includes(one)),
    readProgress: permissions.includes('progress.read'),
    enrol: manage && readPeople,
    remove: manage,
    readGroups: readPeople,
    readAudit: permissions.includes('audit.read'),
  };
}
