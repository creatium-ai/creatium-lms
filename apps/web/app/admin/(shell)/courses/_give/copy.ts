import { GIVE_COURSES_LIMITS, type GiveCoursesCheckResponse } from '@open-lms/contracts';
import type { Failure } from '../_actions/outcome';
import { EMAILS_OFF, EMAILS_ON } from '../_copy/assign-file';
import { failureText } from '../_copy/reasons';
import { DUE_COPY, dueOn } from '../_due/due-copy';
import { people } from '../_enrol/enrol-copy';

const { people: MOST, courses: MOST_COURSES } = GIVE_COURSES_LIMITS;

export const GIVE_COPY = {
  give: 'Give courses',
  giveSeveral: 'Give several courses',
  search: 'Search courses by name',
  list: 'Courses to choose from',
  none: 'No course matches. Try another name.',
  loading: 'Finding courses',
  more: 'Show more courses',
  failed: 'Courses could not be loaded. Your choices are kept.',
  retry: 'Try again',
  clear: 'Clear choices',
  count: 'Continue',
  again: 'Count again',
  back: 'Back',
  cancel: 'Cancel',
  close: 'Close',
  done: 'Done',
  keeps: 'Who has a course already keeps it as it is, with its due date and progress.',
  nobody: 'Nobody here can be given a course.',
  tooMany: 'There are too many people here to choose at once. Narrow the list first.',
  running: 'Enrolling',
  changed: 'People or courses changed meanwhile, so nothing was saved. This is the new count.',
  notCounted: 'The LMS could not be reached, so nothing was counted or saved. Try again.',
  unsure:
    'No clear answer came, so this may have been saved or not. Count again to see what is there now.',
  nowOnly: 'Only the people who are in it now get them. Who joins later does not.',
} as const;

const coursesText = (count: number): string => (count === 1 ? '1 course' : `${count} courses`);
export const giveTitle = (count: number): string => `Give courses to ${people(count)}`;

/** How many courses these people can be given at once. */
export const mostCourses = (who: number): number => (who > MOST ? 1 : MOST_COURSES);
export const ruleText = (who: number): string =>
  who > MOST
    ? `You chose more than ${MOST} people, so they can get one course at a time. For several courses, choose up to ${MOST} people.`
    : `Up to ${MOST_COURSES} published courses at once. For more than ${MOST} people, one course at a time.`;
export const chosenCourses = (count: number, most: number): string =>
  count === 0 ? 'No course chosen yet' : `${count} of ${most} chosen`;
/** A draft goes with no other course. */
export const courseLabel = ({ title, published }: { title: string; published: boolean }): string =>
  published ? title : `${title} (not published yet, by itself only)`;
/** Asked, and off until somebody says yes. */
export const moveText = (count: number): string =>
  `Give the new date to the ${people(count)} who ${count === 1 ? 'has' : 'have'} this course already, too`;

export const sizeText = ({ people: who, courses }: GiveCoursesCheckResponse): string =>
  `${people(who)}, ${coursesText(courses)}`;

const have = (count: number): string =>
  count === 1 ? '1 is there already' : `${count} are there already`;
/** "30 new, 6 are there already": each is one course of one person. */
export function countsText({ new: fresh, existing }: GiveCoursesCheckResponse): string {
  return existing === 0 ? `${fresh} new` : `${fresh} new, ${have(existing)}`;
}

function nothingText({ people: who, courses, haveIt }: GiveCoursesCheckResponse): string {
  if (who === 0) {
    return 'None of these people can be given a course now, so there is nothing to save.';
  }
  if (courses === 0) {
    return 'None of these courses can be given now, so there is nothing to save.';
  }
  return haveIt.length > 0
    ? 'Everyone has this course already.'
    : 'Everyone has these courses already, so there is nothing to save.';
}

type Names = ReadonlyMap<string, string>;
const SHOWN = 10;
function named(ids: readonly string[], names: Names): string {
  const shown = ids.slice(0, SHOWN).map((id) => names.get(id) ?? id);
  const more = ids.length - shown.length;
  return `${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}

export interface Shown {
  counts: GiveCoursesCheckResponse;
  people: Names;
  courses: Names;
  dueAt: string | null;
  /** Whether who has the course already gets the date too. */
  moves: boolean;
}

/** What saving does, a line each, only as far as there is something to say. */
export function previewLines({ counts, people: who, courses, dueAt, moves }: Shown): string[] {
  const { peopleLeftOut, coursesLeftOut, returns } = counts;
  const fresh = counts.new > 0;
  const used = [...courses.keys()].filter((id) => !coursesLeftOut.includes(id));
  const dated = (): string => dueOn(dueAt ?? '');
  const lines: [boolean, () => string][] = [
    [used.length > 0, () => `Courses: ${named(used, courses)}.`],
    [!fresh, () => nothingText(counts)],
    [moves, () => `${dated()}, for everyone. Who has the course already keeps their progress.`],
    [!moves && fresh && dueAt !== null, () => `${dated()}, for the new ones only.`],
    [!moves && fresh && counts.existing > 0, () => GIVE_COPY.keeps],
    [counts.isDraft, () => 'This course is not published yet. People see it once it is.'],
    [returns > 0, () => `Given back after it was taken away: ${returns}.`],
    [
      peopleLeftOut.length > 0,
      () => `Left out, as they are deactivated or gone: ${named(peopleLeftOut, who)}.`,
    ],
    [
      coursesLeftOut.length > 0,
      () => `Left out, as they are not published: ${named(coursesLeftOut, courses)}.`,
    ],
    [fresh, () => (counts.courseEmails ? EMAILS_ON : EMAILS_OFF)],
  ];
  return lines.filter(([isSaid]) => isSaid).map(([, line]) => line());
}

export const savedText = (given: number): string =>
  given === 1 ? '1 course was given.' : `${given} courses were given.`;
export const alreadyText = (existing: number): string | null =>
  existing === 0 ? null : `${have(existing)} and stayed as they were.`;

const BUSY = 'Another change is being made right now, so nothing was saved. Try again.';
export const problemText = (failure: Failure | { kind: 'past' }): string =>
  failure.kind === 'past' ? DUE_COPY.dateWrong : failureText(failure, BUSY);

/** Nothing was being saved, so it does not talk about saving. */
export function everyoneFailed(failure: Failure): string {
  switch (failure.kind) {
    case 'signed_out':
      return 'Your session has ended. Reload the page to sign in again.';
    case 'forbidden':
      return 'You can no longer see these people. Your roles may have changed.';
    case 'gone':
      return 'This is no longer here. It may have been deleted.';
    default:
      return 'The people could not be loaded. Try again.';
  }
}
