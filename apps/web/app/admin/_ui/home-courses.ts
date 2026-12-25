import { hiddenText, learnersText, together } from '../(shell)/courses/_copy/hidden';
import { cardText } from '../(shell)/courses/_copy/courses';
import type { CourseText } from '../(shell)/courses/_list/CourseGrid';
import type { HomeCourse } from '../(shell)/courses/_list/load';
import { percentDone } from './percent';

interface CourseLine {
  note?: string;
  /** Null keeps the bar's room, so the card lines up with its neighbours. */
  progress?: number | null;
}

/**
 * What Home says under a course's type and state: how many learn it and how far they are, when
 * that is known. The bar shows once someone is done; until then its room stays empty.
 */
export function courseLine(course: HomeCourse): CourseLine {
  const { counts } = course;
  if (counts === null) {
    return {};
  }
  const hidden = hiddenText(course);
  if (hidden !== null) {
    // How far people are says nothing while they cannot see it.
    return { note: hidden, progress: null };
  }
  const { learners, completed } = counts;
  if (learners === 0) {
    return { note: together('No learners yet'), progress: null };
  }
  const share = `${percentDone(completed, learners)}% done`;
  return {
    note: `${learnersText(learners)} • ${together(share)}`,
    progress: completed > 0 ? completed / learners : null,
  };
}

/** All that a card on Home says of a course: its type and state, then its numbers. */
export const homeCardText = (course: HomeCourse): CourseText => ({
  ...cardText(course),
  ...courseLine(course),
});
