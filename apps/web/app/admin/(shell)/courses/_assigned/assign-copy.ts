import type { EnrolmentRuleDryRun } from '@open-lms/contracts';
import type { ListProblem } from '../../../_list/problem';
import { UNSURE_MESSAGE } from '../../../_ui/state-copy';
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
  save: 'Assign',
  saving: 'Assigning',
  remove: 'Remove',
  group: 'Group',
  teamBelow: 'Team, with the teams below it',
  teamAlone: 'Team, without the teams below it',
  everyone: 'Everyone',
  everyoneCaption: 'All people in your organization',
  afterCourse: 'People who finish this course',
  more: 'There are more than can be shown here.',
} as const;

const MANY_CHANGES = 'Another change was being made at that moment. Try again.';
// The API gives one code for another change at the same moment and for another due date.
const otherDueText = (already: string, how: string): string =>
  `Another change was being made, or ${already} already with another due date. To change that date, ${how}. Otherwise try again.`;
const IN_DETAILS =
  'open the Details tab and choose “Change due date” next to its name under “Assigned to”';
const OTHER_DUE = {
  inList: otherDueText('this group or team has this course', IN_DETAILS),
  afterCourse: otherDueText('that course gives this one', IN_DETAILS),
  fromGroup: otherDueText(
    'this group has this course',
    'open the course, go to Details, and choose “Change due date” next to the group under “Assigned to”',
  ),
};
/** Where a course is being given: on its page, from a group's page, or after another course. */
export type GivenFrom = keyof typeof OTHER_DUE;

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

export const countTextFor = (
  count: EnrolmentRuleDryRun,
  who: Audience | Finishers | undefined,
): string => (who?.kind === 'course' ? afterCountText(who.name, count) : countText(count));

export const actionsFor = (name: string): string => `Actions for ${name}`;
export const showAllText = (count: number): string => `Show all ${count}`;

export function assignedText({ kind, name }: Audience | Finishers, created: boolean): string {
  if (kind === 'course') {
    return afterGivenText(name, created);
  }
  return created
    ? `${name} now has this course.`
    : `${name} had this course already, so nothing changed.`;
}

export const giveHeading = (group: string): string => `Give a course to ${group}`;
export const givenText = (group: string, course: string, created: boolean): string =>
  created ? `${group} now has ${course}.` : `${group} had ${course} already, so nothing changed.`;

type Removed = Pick<AssignedRow, 'name' | 'afterCourse'>;
export const removeTitle = ({ name, afterCourse }: Removed): string =>
  afterCourse ? afterRemoveTitle(name) : `Take this course from ${name}?`;
export const removeBody = ({ name, afterCourse }: Removed): string =>
  afterCourse
    ? AFTER_COPY.removeBody
    : `People who have it only through ${name} can no longer open it. What they did so far is kept.`;
export const removedText = ({ name, afterCourse }: Removed): string =>
  afterCourse ? afterRemovedText(name) : `${name} no longer has this course.`;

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
    case 'unreachable':
      // A large group can take longer than the wait for an answer. Asking twice makes no second rule.
      return UNSURE_MESSAGE;
    default:
      return failureText(failure, OTHER_DUE[from]);
  }
}

export const removeFailed = (failure: Failure): string =>
  failure.kind === 'gone'
    ? 'It was taken away already, or the course was deleted.'
    : failureText(failure, MANY_CHANGES);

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
