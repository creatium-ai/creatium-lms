import type { CourseCard } from '../_course/model';

const NUMBER = new Intl.NumberFormat('en-GB');

/** Kept on one line, so a narrow card breaks between two facts and not inside one. */
export const together = (words: string): string => words.replaceAll(' ', '\u00a0');

/** "2 learners", kept on one line. */
export const learnersText = (count: number): string =>
  together(`${NUMBER.format(count)} ${count === 1 ? 'learner' : 'learners'}`);

/**
 * Who does not see a course because it is a draft. Null when nobody misses it: those who completed
 * it before it was unpublished still see it.
 */
export function hiddenText({ state, counts }: Pick<CourseCard, 'state' | 'counts'>): string | null {
  if (state === 'published' || !counts) {
    return null;
  }
  const { learners, completed } = counts;
  const hidden = learners - completed;
  if (hidden <= 0) {
    return null;
  }
  const all = learnersText(learners);
  return `Not visible to ${completed === 0 ? all : `${NUMBER.format(hidden)} of ${all}`}`;
}

/** What to do about it, on the course's own page. */
export const HIDDEN_COPY = {
  next: 'They see it once it is published.',
  publish: 'Publish',
} as const;
