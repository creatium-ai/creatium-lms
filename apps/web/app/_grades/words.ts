import {
  gradeShares,
  scorePercent,
  type CourseGradeResult,
  type GradedLesson,
  type LessonScore,
} from '@open-lms/contracts';
import { toScores, type Score } from '../admin/(shell)/courses/_scores/score-words';

export const GRADES_COPY = {
  grade: 'Course grade',
  none: 'No score yet',
  notCounted: 'Does not count',
} as const;

const SMALLEST = 0.01;

/** "82%", "82% so far" while a lesson that counts has no final score, or null without any. */
export function gradeText(grade: CourseGradeResult): string | null {
  if (grade.status === 'graded') {
    return `${scorePercent(grade.score)}%`;
  }
  return grade.status === 'off' || grade.soFar === null
    ? null
    : `${scorePercent(grade.soFar)}% so far`;
}

/** How much of the grade each lesson is, in the order given: "Counts 40%". */
export const shareTexts = (weights: readonly number[]): string[] =>
  gradeShares(weights).map((share) => {
    if (share === 0) {
      return GRADES_COPY.notCounted;
    }
    return share < SMALLEST ? 'Counts under 1%' : `Counts ${Math.round(share * 100)}%`;
  });

export interface LessonLine {
  id: string;
  title: string;
  /** Null while there is none. */
  score: Score | null;
}

/** One line for each lesson that can bring a score, also for one that has none yet. */
export function lessonLines(
  lessons: readonly GradedLesson[],
  scores: readonly LessonScore[],
): LessonLine[] {
  const byLesson = new Map(scores.map((score) => [score.lessonId, score]));
  return lessons.map(({ id, title }) => {
    const found = byLesson.get(id);
    const [score] = found ? toScores([{ ...found, item: { id, title } }]) : [];
    return { id, title, score: score ?? null };
  });
}
