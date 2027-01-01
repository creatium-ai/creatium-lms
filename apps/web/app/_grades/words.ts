import {
  gradeShares,
  isAtLeast,
  levelOf,
  scorePercent,
  type CategoryGrade,
  type CourseGradeResult,
  type GradeCategory,
  type GradedLesson,
  type GradeLevel,
  type LessonScore,
  type MyCourseGrades,
} from '@open-lms/contracts';
import { scoreText, toScores, type Score } from '../admin/(shell)/courses/_scores/score-words';

export const GRADES_COPY = {
  grade: 'Course grade',
  none: 'No score yet',
  marked: 'Marked complete',
  /** Every lesson that counts was marked, and none has a score. */
  onlyMarked: 'No grade, marked complete',
  notCounted: 'Does not count',
  corrected: 'Changed by your trainer',
} as const;

const SMALLEST = 0.01;

const percent = (score: number | null, final: boolean): string | null =>
  score === null ? null : `${scorePercent(score)}%${final ? '' : ' so far'}`;

/**
 * "82%", "82%, Proficient" in a course that names levels, "82% so far" while a lesson that counts
 * has no final score, or null without any. A grade that may still change has no level.
 */
export function gradeText(grade: CourseGradeResult, levels?: readonly GradeLevel[]): string | null {
  if (grade.status === 'graded') {
    return [percent(grade.score, true), levelOf(levels, grade.score)].filter(Boolean).join(', ');
  }
  if (grade.status === 'marked') {
    return GRADES_COPY.onlyMarked;
  }
  return grade.status === 'off' ? null : percent(grade.soFar, false);
}

function shareText(share: number): string {
  if (share === 0) {
    return GRADES_COPY.notCounted;
  }
  return share < SMALLEST ? 'Counts under 1%' : `Counts ${Math.round(share * 100)}%`;
}

/** How much of the grade each lesson is, in the order given: "Counts 40%". */
export const shareTexts = (
  lessons: readonly Pick<GradedLesson, 'weight' | 'categoryId'>[],
  categories?: readonly GradeCategory[],
): string[] => gradeShares(lessons, categories).map(shareText);

const totalText = ({ score, final, marked }: CategoryGrade): string | null =>
  marked ? GRADES_COPY.marked : percent(score, final);

export interface CategoryLine {
  id: string;
  name: string;
  share: string;
  /** Null while no lesson that counts in it has a score. */
  grade: string | null;
}

/** One line for each category of the course, with the grade in it. */
export function categoryLines(
  lessons: readonly GradedLesson[],
  grade: CourseGradeResult,
  categories: readonly GradeCategory[] = [],
): CategoryLine[] {
  const shares = gradeShares(lessons, categories);
  const totals = grade.status === 'off' ? [] : (grade.categories ?? []);
  return categories.map(({ id, name }) => {
    const share = shares.reduce(
      (sum, one, at) => (lessons[at]?.categoryId === id ? sum + one : sum),
      0,
    );
    const total = totals.find((one) => one.id === id);
    return {
      id,
      name,
      share: shareText(share),
      grade: total ? totalText(total) : null,
    };
  });
}

/** What a learner needs to pass, and what is missing until then. Empty without a pass grade. */
export function passTexts({
  passPercent,
  grade,
  lessons,
  completed,
  renewing,
}: Extract<MyCourseGrades, { enabled: true }>): string[] {
  // Nobody asks a grade of a person whose every lesson that counts was marked as completed.
  if (passPercent === undefined || grade.status === 'off' || grade.status === 'marked') {
    return [];
  }
  const needed = `You need ${passPercent}% to pass.`;
  if (completed) {
    return [needed];
  }
  if (renewing) {
    return [needed, 'For your new certificate, only scores from this time count.'];
  }
  if (grade.status === 'graded') {
    return isAtLeast(grade.score, passPercent)
      ? [needed, 'You have it. Finish the lessons that are left to complete the course.']
      : [needed, 'Your grade is below that. A better score in a lesson can raise it.'];
  }
  const missing = lessons.filter(({ id }) => grade.missing.includes(id)).map(({ title }) => title);
  return missing.length === 0 ? [] : [needed, `Still to be scored: ${missing.join(', ')}.`];
}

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
