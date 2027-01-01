import {
  gradeShares,
  scorePercent,
  type CourseGradeResult,
  type GradedLesson,
  type LessonScore,
} from '@open-lms/contracts';
import { scoreText, toScores, type Score } from '../admin/(shell)/courses/_scores/score-words';

export const GRADES_COPY = {
  grade: 'Course grade',
  none: 'No score yet',
  marked: 'Marked complete',
  /** Every lesson that counts was marked, and none has a score. */
  onlyMarked: 'No grade, marked complete',
  notCounted: 'Does not count',
} as const;

const SMALLEST = 0.01;

/** "82%", "82% so far" while a lesson that counts has no final score, or null without any. */
export function gradeText(grade: CourseGradeResult): string | null {
  if (grade.status === 'graded') {
    return `${scorePercent(grade.score)}%`;
  }
  if (grade.status === 'marked') {
    return GRADES_COPY.onlyMarked;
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
  /** Completed by hand and without a final score, so the grade leaves it out. */
  isMarked: boolean;
}

export interface Scored {
  scores: readonly LessonScore[];
  markedComplete: readonly string[];
}

/** "80%, passed", "Marked complete", or that there is no score yet. */
export function lineText({ score, isMarked }: LessonLine): string {
  const words = [score && scoreText(score), isMarked && GRADES_COPY.marked];
  return words.filter(Boolean).join(', ') || GRADES_COPY.none;
}

/** One line for each lesson that can bring a score, also for one that has none yet. */
export function lessonLines(
  lessons: readonly GradedLesson[],
  { scores, markedComplete }: Scored,
): LessonLine[] {
  const byLesson = new Map(scores.map((score) => [score.lessonId, score]));
  return lessons.map(({ id, title }) => {
    const found = byLesson.get(id);
    const [score] = found ? toScores([{ ...found, item: { id, title } }]) : [];
    return { id, title, score: score ?? null, isMarked: markedComplete.includes(id) };
  });
}
