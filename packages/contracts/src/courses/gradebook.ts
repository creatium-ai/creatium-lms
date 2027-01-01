import { z } from 'zod';
import { LearnerProgress, ReportedScore } from './attempt.js';
import { CourseListQuery } from './course.js';
import { CourseGradeResult, GradeWeight } from './course-grade.js';
import { MAX_COURSE_ITEMS } from './modules.js';
import { PageQuery, pageOf } from './paging.js';

/** A lesson that can bring a score. A course that is one thing of its own has its own id here. */
export const GradedLesson = z.object({ id: z.guid(), title: z.string(), weight: GradeWeight });
export type GradedLesson = z.infer<typeof GradedLesson>;

const GradedLessons = z.array(GradedLesson).max(MAX_COURSE_ITEMS);

/** The settings as an author edits them. The weights are kept while grades are off. */
export const CourseGrading = z.object({
  enabled: z.boolean(),
  lessons: GradedLessons,
  /** People already have scores here, so other weights change grades they can see. */
  hasScores: z.boolean(),
});
export type CourseGrading = z.infer<typeof CourseGrading>;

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
  }),
]);
export type MyCourseGrades = z.infer<typeof MyCourseGrades>;
