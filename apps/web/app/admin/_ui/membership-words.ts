import type { AuditEvent } from '@open-lms/contracts';
import { badgePhrase, groupPhrase, inCourse } from './place-name';

export type AfterName = (role: string, place: AuditEvent['within']) => string;

/** What someone did with a group or an enrollment, said before the name. */
export const MEMBERSHIP_DID: Readonly<Record<string, string>> = {
  'role.exported': 'exported the role assignments in',
  'group.created': 'created',
  'group.updated': 'changed',
  'group.deleted': 'deleted',
  'group.members_added': 'added people to',
  'group.members_removed': 'removed people from',
  'group.person_added': 'added',
  'group.person_removed': 'removed',
  'badge.given': 'gave',
  'badge.taken_back': 'took back from',
  'enrolment.added': 'enrolled',
  'enrolment.several_added': 'gave courses to people in',
  'enrolment.removed': 'took back the enrollment of',
  'enrolment.due_changed': 'changed the due date of',
  'enrolment.waitlisted': 'put on the waitlist',
  'enrolment.declined': 'declined the request of',
  'enrolment.marked_complete': 'marked',
  'enrolment.mark_removed': 'undid the completion of',
  'enrolment.attendance_marked': 'marked the attendance of',
  'enrolment.lesson_marked': 'marked a lesson as completed for',
  'enrolment.lesson_mark_removed': 'undid a completed lesson of',
  'enrolment.renewed': 'began to renew the certificate of',
  'enrolment.entry_approved': 'approved an entry of',
  'enrolment.entry_removed': 'removed an entry of',
  'enrolment.grade_corrected': 'corrected a score of',
  'enrolment.hand_in_reviewed': 'reviewed the assignment of',
  'enrolment.peer_review_given': 'gave another learner the assignment of',
  'enrolment.peer_review_removed': 'took away a review of the assignment of',
  'enrolment.end_changed': 'changed when access ends for',
  'course.due_dates_changed': 'changed due dates in',
  'enrolment.exported': 'exported the learners of every course in',
  'enrolment_rule.created': 'added an enrollment rule to',
  'enrolment_rule.deleted': 'removed an enrollment rule from',
  'enrolment_rule.due_changed': 'changed a due date of',
  'enrolment_rule.category_added': 'assigned a course category in',
  'enrolment_rule.category_removed': 'took back a course category in',
};

/** What follows the name of a person who was enrolled, put in a group or given a badge. */
export const MEMBERSHIP_AFTER: Readonly<Record<string, AfterName>> = {
  'group.person_added': (_role, place) => `to ${groupPhrase(place)}`,
  'group.person_removed': (_role, place) => `from ${groupPhrase(place)}`,
  'badge.given': (_role, place) => badgePhrase(place),
  'badge.taken_back': (_role, place) => badgePhrase(place),
  'enrolment.added': inCourse,
  'enrolment.removed': inCourse,
  'enrolment.due_changed': inCourse,
  'enrolment.waitlisted': inCourse,
  'enrolment.declined': inCourse,
  'enrolment.marked_complete': (role, place) => `as completed ${inCourse(role, place)}`,
  'enrolment.mark_removed': inCourse,
  'enrolment.attendance_marked': inCourse,
  'enrolment.lesson_marked': inCourse,
  'enrolment.lesson_mark_removed': inCourse,
  'enrolment.renewed': inCourse,
  'enrolment.entry_approved': inCourse,
  'enrolment.entry_removed': inCourse,
  'enrolment.grade_corrected': inCourse,
  'enrolment.hand_in_reviewed': inCourse,
  'enrolment.peer_review_given': inCourse,
  'enrolment.peer_review_removed': inCourse,
  'enrolment.end_changed': inCourse,
};

const COUNTED: Readonly<Record<string, (people: string) => string>> = {
  'course.due_dates_changed': (people) => `changed the due date of ${people} in`,
  'group.members_added': (people) => `added ${people} to`,
  'group.members_removed': (people) => `removed ${people} from`,
};

/** "added 12 people to", when the record says how many. A directory's older records do not. */
export function countedPeople(
  action: string,
  { people }: AuditEvent['details'],
): string | undefined {
  const words = Object.hasOwn(COUNTED, action) ? COUNTED[action] : undefined;
  if (!words || typeof people !== 'string' || !/^\d+$/.test(people)) {
    return undefined;
  }
  const count = Number(people);
  return words(`${count.toLocaleString('en-US')} ${count === 1 ? 'person' : 'people'}`);
}
