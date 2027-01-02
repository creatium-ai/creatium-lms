import { summarizeCourseCircle, type EnrolmentRuleDryRun } from '@open-lms/contracts';
import { people } from '../_enrol/enrol-copy';

/** The words for a course that whoever finishes another one, or is in it, gets. */
export const AFTER_COPY = {
  choice: 'People who finish a course',
  field: 'The course to finish first',
  enrolledChoice: 'People enrolled in a course',
  enrolledField: 'The course they are in',
  gone: 'One of the two courses no longer exists. Choose another one.',
  removeBody:
    'People who got this course only from this rule lose it, and what they did is kept. People who finished it keep it.',
} as const;

const FINISHING = {
  nobody: 'has finished',
  one: 'has finished',
  many: 'have finished',
  first: 'Anyone who finishes it gets this course then.',
  later: 'Anyone who finishes it later gets it then.',
};
const BEING_IN = {
  nobody: 'is enrolled in',
  one: 'is enrolled in',
  many: 'are enrolled in',
  first: 'Anyone who joins it gets this course then.',
  later: 'Anyone who joins it later gets it then, and whoever leaves it loses this one.',
};

function gettingIt({ people: all, wouldEnrol }: EnrolmentRuleDryRun): string {
  if (wouldEnrol === 0) {
    return 'All of them have this course already.';
  }
  const who = wouldEnrol === all ? 'All' : String(wouldEnrol);
  return `${who} of them ${wouldEnrol === 1 ? 'gets' : 'get'} this course now.`;
}

/** Who has finished or is in the first course, and how many of them get this one, before saving. */
export function afterCountText(
  first: string,
  counts: EnrolmentRuleDryRun,
  enrolled = false,
): string {
  const words = enrolled ? BEING_IN : FINISHING;
  if (counts.people === 0) {
    return `Nobody ${words.nobody} ${first} yet. ${words.first}`;
  }
  if (counts.people === 1) {
    const now = counts.wouldEnrol === 1 ? 'gets this course now' : 'has this course already';
    return `1 person ${words.one} ${first} and ${now}. ${words.later}`;
  }
  return `${people(counts.people)} ${words.many} ${first}. ${gettingIt(counts)} ${words.later}`;
}

export function circleText(courses: readonly string[]): string {
  const way =
    courses.length > 0
      ? summarizeCourseCircle(courses)
      : 'that course already comes after this one';
  return `This would go in a circle: ${way}. Choose another course.`;
}

export function afterGivenText(first: string, created: boolean, enrolled = false): string {
  const who = enrolled ? `Everyone enrolled in ${first}` : `Everyone who finishes ${first}`;
  return created
    ? `${who} now gets this course.`
    : `${who} got this course already, so nothing changed.`;
}

export const afterRemoveTitle = (first: string): string =>
  `Stop giving this course after ${first}?`;
export const afterRemovedText = (first: string, enrolled = false): string =>
  `${enrolled ? 'Being in' : 'Finishing'} ${first} no longer gives this course.`;
export const finishersOf = (first: string, enrolled = false): string =>
  enrolled ? `people enrolled in ${first}` : `people who finish ${first}`;
