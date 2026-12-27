import { percentDone } from '../../../_ui/percent';
import { typeLabel } from '../_copy/courses';
import { hiddenText, learnersText, together } from '../_copy/hidden';
import type { CourseCard, LearnerCounts } from '../_course/model';

export interface CourseFoot {
  /** What the course is and how many learn it. Empty when neither is known. */
  facts: string;
  /** "64% done". Null for a draft, for nobody, and while the numbers are not known. */
  done: string | null;
  isDraft: boolean;
}

const learnersFact = ({ learners }: LearnerCounts): string =>
  learners === 0 ? together('No learners yet') : learnersText(learners);

const doneOf = ({ learners, completed }: LearnerCounts): string | null =>
  learners === 0 ? null : together(`${percentDone(completed, learners)}% done`);

/** What a card says of a course at its foot. The numbers can come later than the course. */
export function courseFoot(course: CourseCard, counts?: LearnerCounts): CourseFoot {
  const type = course.changed === null ? null : typeLabel(course);
  if (course.state !== 'published') {
    // How far people are says nothing while they cannot see it.
    const facts = hiddenText({ state: course.state, counts }) ?? type ?? '';
    return { facts, done: null, isDraft: true };
  }
  const facts = [type, counts ? learnersFact(counts) : null].filter((fact) => fact !== null);
  return { facts: facts.join(' · '), done: counts ? doneOf(counts) : null, isDraft: false };
}
