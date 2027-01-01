import { z } from 'zod';
import { LearnerProgress } from './attempt.js';
import { ReportedScore } from './reported-score.js';
import { CourseListQuery } from './course.js';
import { CourseGradeResult, type CourseGradeSettings } from './course-grade.js';
import { GradeRules, GradeWeight } from './grade-rules.js';
import { MAX_COURSE_ITEMS } from './modules.js';
import { PageQuery, pageOf } from './paging.js';

/** A lesson that can bring a score. A course that is one thing of its own has its own id here. */
export const GradedLesson = z.object({
  id: z.guid(),
  title: z.string(),
  weight: GradeWeight,
  categoryId: z.guid().optional(),
});
export type GradedLesson = z.infer<typeof GradedLesson>;

const GradedLessons = z.array(GradedLesson).max(MAX_COURSE_ITEMS);

/** The settings as an author edits them. The weights are kept while grades are off. */
export const CourseGrading = z.object({
  enabled: z.boolean(),
  lessons: GradedLessons,
  /** People already have scores here, so other weights change grades they can see. */
  hasScores: z.boolean(),
  ...GradeRules.shape,
});
export type CourseGrading = z.infer<typeof CourseGrading>;

/** The settings of a course, from the course as it is read. */
export function gradeSettingsOf({
  enabled,
  lessons,
  passPercent,
  categories = [],
  levels = [],
}: Omit<CourseGrading, 'hasScores'>): CourseGradeSettings {
  if (!enabled) {
    return { enabled };
  }
  const weights = lessons.map(({ id: itemId, weight, categoryId }) => ({
    itemId,
    weight,
    ...(categoryId !== undefined && { categoryId }),
  }));
  return {
    enabled,
    weights,
    ...(passPercent !== undefined && { passPercent }),
    ...(categories.length > 0 && { categories }),
    ...(levels.length > 0 && { levels }),
  };
}

/** A score in the gradebook, by its lesson. A lesson without one is left out. */
export const LessonScore = ReportedScore.omit({ item: true }).extend({ lessonId: z.guid() });
export type LessonScore = z.infer<typeof LessonScore>;

/**
 * The lessons that somebody marked as completed by hand and that have no final score, so the grade
 * leaves them out. Neither who did so nor why: the learner reads this too.
 */
const MarkedComplete = z.array(z.guid()).max(MAX_COURSE_ITEMS);

export const GradebookQuery = PageQuery.extend({ search: CourseListQuery.shape.search });
export type GradebookQuery = z.infer<typeof GradebookQuery>;

export const GradebookRow = LearnerProgress.pick({
  enrolmentId: true,
  userId: true,
  displayName: true,
  email: true,
}).extend({
  scores: z.array(LessonScore),
  markedComplete: MarkedComplete,
  grade: CourseGradeResult,
});
export type GradebookRow = z.infer<typeof GradebookRow>;

/** One page of the people who have the course now, by name, with their score in each lesson. */
export const Gradebook = pageOf(GradebookRow).extend({
  course: z.object({ id: z.guid(), title: z.string() }),
  enabled: z.boolean(),
  lessons: GradedLessons,
  ...GradeRules.shape,
});
export type Gradebook = z.infer<typeof Gradebook>;

/** The learner's own grades. Nothing but `enabled` while the course gives none. */
export const MyCourseGrades = z.discriminatedUnion('enabled', [
  z.object({ enabled: z.literal(false) }),
  z.object({
    enabled: z.literal(true),
    lessons: GradedLessons,
    scores: z.array(LessonScore),
    markedComplete: MarkedComplete,
    grade: CourseGradeResult,
    /** They completed the course, so no pass grade stands between them and that. */
    completed: z.boolean().optional(),
    /** They take the course again for a new certificate, so the scores from before pass nothing. */
    renewing: z.literal(true).optional(),
    ...GradeRules.shape,
  }),
]);
export type MyCourseGrades = z.infer<typeof MyCourseGrades>;
