import type { EnrolmentRuleDryRun } from '@open-lms/contracts';
import type { ListProblem } from '../../../_list/problem';
import type { AssignResult, Audience, CountResult, Finishers } from '../_actions/assign';
import type { Failure } from '../_actions/outcome';
import { failureText } from '../_copy/reasons';
import { DUE_COPY } from '../_due/due-copy';
import { people } from '../_enrol/enrol-copy';
import {
  AFTER_COPY,
  afterCountText,
  afterGivenText,
  afterRemovedText,
  afterRemoveTitle,
  circleText,
} from './after-copy';
import { alreadyText, otherDueText, type GivenFrom } from './already-copy';
import type { AssignedRow } from './model';

export const ASSIGN_COPY = {
  title: 'Assigned to',
  intro: 'People who join later get it too.',
  list: 'Who gets this course',
  empty: 'No group or team has this course yet.',
  open: 'Assign',
  heading: 'Assign this course',
  who: 'Who gets it',
  members: 'A group or team',
  fromEnrol: 'Assign to a group or team',
  give: 'Give a course',
  courseField: 'Course',
  chooseCourse: 'Choose a course',
  searchCourses: 'Search courses',
  coursesFailed: 'Courses could not be searched just now. Try again.',
  draft: 'Draft',
  field: 'Group or team',
  choose: 'Choose a group or team',
  search: 'Search groups and teams',
  hint: 'Type part of its name.',
  searchFailed: 'Groups and teams could not be searched just now. Try again.',
  below: 'Include the teams below it',
  counting: 'Counting people',
  retry: 'Try again',
  cancel: 'Cancel',
  done: 'Done',
  save: 'Assign',
  saving: 'Assigning',
  remove: 'Remove',
  group: 'Group',
  teamBelow: 'Team, with the teams below it',
  teamAlone: 'Team, without the teams below it',
  everyone: 'Everyone',
  everyoneCaption: 'All people in your organization',
  afterCourse: 'People who finish it',
  inCourse: 'People enrolled in it',
  more: 'There are more than can be shown here.',
} as const;

const MANY_CHANGES = 'Another change was being made at that moment. Try again.';

/** The line under a choice: what it is and how big, or where it sits. */
export function describe(audience: Audience): string {
  if (audience.kind === 'group') {
    return `Group, ${people(audience.memberCount)}`;
  }
  const kind = audience.unitKind === 'team' ? 'Team' : 'Division';
  return audience.path === '' ? kind : `${kind} in ${audience.path}`;
}

/** What assigning would do now, before it is done. */
export function countText({ people: all, alreadyEnrolled, wouldEnrol }: EnrolmentRuleDryRun) {
  if (all === 0) {
    return 'Nobody is in it yet. People get this course when they join.';
  }
  if (wouldEnrol === 0) {
    return all === 1
      ? 'The 1 person in it has this course already.'
      : `All ${all} people in it have this course already.`;
  }
  const now = `${people(wouldEnrol)} will get this course.`;
  return alreadyEnrolled === 0
    ? now
    : `${now} ${alreadyEnrolled} more ${alreadyEnrolled === 1 ? 'has' : 'have'} it already.`;
}

/** What the choice means: that they have the course already, or how many people get it. */
export function countTextFor(
  count: EnrolmentRuleDryRun,
  who: Audience | Finishers,
  from: GivenFrom,
): string {
  if (count.assigned) {
    return alreadyText(count.assigned.due, from);
  }
  return who.kind === 'course' ? afterCountText(who.name, count, who.enrolled) : countText(count);
}

export const fromCategory = (category: string): string => `From the category ${category}`;
export const actionsFor = (name: string): string => `Actions for ${name}`;
export const showAllText = (count: number): string => `Show all ${count}`;

export function assignedText(who: Audience | Finishers, created: boolean): string {
  const { name } = who;
  if (who.kind === 'course') {
    return afterGivenText(name, created, who.enrolled);
  }
  return created
    ? `${name} now has this course.`
    : `${name} had this course already, so nothing changed.`;
}

export const giveHeading = (group: string): string => `Give a course to ${group}`;
export const givenText = (group: string, course: string, created: boolean): string =>
  created ? `${group} now has ${course}.` : `${group} had ${course} already, so nothing changed.`;

type Removed = Pick<AssignedRow, 'name' | 'afterCourse' | 'enrolled'>;
export const removeTitle = ({ name, afterCourse }: Removed): string =>
  afterCourse ? afterRemoveTitle(name) : `Take this course from ${name}?`;
export const removeBody = ({ name, afterCourse }: Removed): string =>
  afterCourse
    ? AFTER_COPY.removeBody
    : `People who have it only through ${name} can no longer open it, and what they did so far is kept. People who finished it keep it.`;
export const removedText = ({ name, afterCourse, enrolled }: Removed): string =>
  afterCourse ? afterRemovedText(name, enrolled) : `${name} no longer has this course.`;

const GONE = 'This group or team, or the course, no longer exists. Choose another one.';
const goneText = (from: GivenFrom): string => (from === 'afterCourse' ? AFTER_COPY.gone : GONE);

export function countFailed(
  failure: Exclude<CountResult, { kind: 'counted' }>,
  from: GivenFrom = 'inList',
): string {
  switch (failure.kind) {
    case 'gone':
      return goneText(from);
    case 'circle':
      return circleText(failure.courses);
    case 'unreachable':
      return 'The LMS could not be reached, so people could not be counted.';
    default:
      return failureText(failure, MANY_CHANGES);
  }
}

export function assignFailed(
  failure: Exclude<AssignResult, { kind: 'assigned' }>,
  from: GivenFrom = 'inList',
): string {
  switch (failure.kind) {
    case 'past':
      return DUE_COPY.dateWrong;
    case 'gone':
      return goneText(from);
    case 'circle':
      return circleText(failure.courses);
    case 'unconfirmed':
    case 'unreachable':
      return 'The assignment may have been saved. Check the current assignments before giving this course again.';
    case 'auth_unavailable':
      return 'The LMS could not verify your sign-in. Try again.';
    default:
      return failureText(failure, otherDueText(from));
  }
}

export function removeFailed(failure: Failure | { kind: 'due_moved' }): string {
  if (failure.kind === 'due_moved') {
    return 'The due date changed. Review the assignment before removing it.';
  }
  return failure.kind === 'gone'
    ? 'It was taken away already, or the course was deleted.'
    : failureText(failure, MANY_CHANGES);
}

export function assignedProblem(problem: ListProblem): string {
  switch (problem.kind) {
    case 'session':
      return 'Your session has changed. Reload the page to sign in again.';
    case 'forbidden':
      return 'You can no longer see which groups and teams have this course. Your roles may have changed.';
    case 'unavailable':
      return 'The LMS could not be reached, so groups and teams are not shown. Check your connection, then reload.';
    default:
      return problem.kind === 'error' && problem.requestId
        ? `Groups and teams could not be shown. Reload the page. Reference ${problem.requestId}.`
        : 'Groups and teams could not be shown. Reload the page.';
  }
}
