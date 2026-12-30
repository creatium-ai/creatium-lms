import { summarizeCourseCircle, type EnrolmentRuleDryRun } from '@open-lms/contracts';
import { people } from '../_enrol/enrol-copy';

/** The words for a course that whoever finishes another one gets. */
export const AFTER_COPY = {
  choice: 'People who finish a course',
  field: 'The course to finish first',
  gone: 'One of the two courses no longer exists. Choose another one.',
  removeBody: 'People who got this course only from this rule lose it. What they did is kept.',
} as const;

const LATER = 'Anyone who finishes it later gets it then.';

function gettingIt({ people: all, wouldEnrol }: EnrolmentRuleDryRun): string {
  if (wouldEnrol === 0) {
    return 'All of them have this course already.';
  }
  const who = wouldEnrol === all ? 'All' : String(wouldEnrol);
  return `${who} of them ${wouldEnrol === 1 ? 'gets' : 'get'} this course now.`;
}

/** Who has finished the first course, and how many of them get this one, before it is saved. */
export function afterCountText(first: string, counts: EnrolmentRuleDryRun): string {
  if (counts.people === 0) {
    return `Nobody has finished ${first} yet. Anyone who finishes it gets this course then.`;
  }
  if (counts.people === 1) {
    const now = counts.wouldEnrol === 1 ? 'gets this course now' : 'has this course already';
    return `1 person has finished ${first} and ${now}. ${LATER}`;
  }
  return `${people(counts.people)} have finished ${first}. ${gettingIt(counts)} ${LATER}`;
}

export function circleText(courses: readonly string[]): string {
  const way =
    courses.length > 0
      ? summarizeCourseCircle(courses)
      : 'that course already comes after this one';
  return `This would go in a circle: ${way}. Choose another course.`;
}

export const afterGivenText = (first: string, created: boolean): string =>
  created
    ? `Everyone who finishes ${first} now gets this course.`
    : `Everyone who finishes ${first} got this course already, so nothing changed.`;

export const afterRemoveTitle = (first: string): string =>
  `Stop giving this course after ${first}?`;
export const afterRemovedText = (first: string): string =>
  `Finishing ${first} no longer gives this course.`;
export const finishersOf = (first: string): string => `people who finish ${first}`;
