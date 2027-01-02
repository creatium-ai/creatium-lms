import { and, asc, eq, inArray, ne, or } from 'drizzle-orm';
import { courseItems, courseModules, courses } from '../schema.js';
import { type GradeCategoryJson, type GradeLevelJson } from '../schema/course-rules.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { courseInScope } from './course-scope.js';
import { isRequired, THE_ITEM } from './items/shown.js';
import { notDeleted } from './not-deleted.js';

/** What can report a score: the kinds that `listKeptResults` reads, but for a content package. */
const SCORED_KINDS = ['scorm', 'cmi5', 'lti', 'questions', 'assignment'] as const;
const ALONE = 1;

export interface GradedLessonRow {
  id: string;
  title: string;
  weight: number;
  /** Left out for one that is in no category. */
  categoryId?: string;
}

/** What a course adds to its grade. Each is left out by a course that does not use it. */
export interface GradeExtras {
  passPercent?: number;
  categories?: GradeCategoryJson[];
  levels?: GradeLevelJson[];
}

export interface GradedCourse extends GradeExtras {
  id: string;
  title: string;
  enabled: boolean;
  lessons: GradedLessonRow[];
}

/**
 * Which lessons have a place in the course grade: the one rule for the settings, the gradebook,
 * its file and the learner. One that was taken out or is hidden has none, and neither has an
 * optional one: a learner may leave it, and the grade has to be complete without it.
 */
const inTheGrade = and(
  isRequired(THE_ITEM),
  inArray(courseItems.kind, SCORED_KINDS),
  or(ne(courseItems.kind, 'scorm'), ne(courseItems.completionRule, 'on_open')),
);

const EXTRAS = {
  passPercent: courses.gradePassPercent,
  categories: courses.gradeCategories,
  levels: courses.gradeLevels,
};
const LESSON = {
  id: courseItems.id,
  title: courseItems.title,
  weight: courseItems.gradeWeight,
  categoryId: courseItems.gradeCategoryId,
};

const extrasOf = ({
  passPercent,
  categories,
  levels,
}: {
  passPercent: number | null;
  categories: GradeCategoryJson[];
  levels: GradeLevelJson[];
}): GradeExtras => ({
  ...(passPercent !== null && { passPercent }),
  ...(categories.length > 0 && { categories }),
  ...(levels.length > 0 && { levels }),
});

/** One that comes back may name a category that went meanwhile, and is then in none. */
function toLesson(
  { categoryId, ...lesson }: Omit<GradedLessonRow, 'categoryId'> & { categoryId: string | null },
  categories: readonly GradeCategoryJson[],
): GradedLessonRow {
  return categoryId !== null && categories.some(({ id }) => id === categoryId)
    ? { ...lesson, categoryId }
    : lesson;
}

/**
 * A course with the lessons that can bring a score, in order. Undefined for one the scope does not
 * cover. A course that is one thing of its own is its only lesson.
 */
export async function findGradedCourse(
  db: Database,
  scope: UnitScope,
  courseId: string,
): Promise<GradedCourse | undefined> {
  const rows = await db
    .select({
      title: courses.title,
      enabled: courses.gradesEnabled,
      hasModules: courses.hasModules,
      kind: courses.kind,
      rule: courses.completionRule,
      extras: EXTRAS,
      lesson: LESSON,
    })
    .from(courses)
    .leftJoin(courseItems, and(eq(courseItems.courseId, courses.id), inTheGrade))
    .leftJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .where(
      and(
        eq(courses.id, courseId),
        eq(courses.organisationId, scope.organisationId),
        notDeleted,
        courseInScope(scope, courses.id),
      ),
    )
    .orderBy(asc(courseModules.position), asc(courseItems.position));
  const [course] = rows;
  if (!course) {
    return undefined;
  }
  const { title, enabled, hasModules, kind, rule, extras } = course;
  const isScored = rule !== 'on_open' && SCORED_KINDS.some((scored) => scored === kind);
  const alone = isScored ? [{ id: courseId, title, weight: ALONE }] : [];
  const lessons = hasModules
    ? rows.flatMap(({ lesson }) => (lesson ? toLesson(lesson, extras.categories) : []))
    : alone;
  return { id: courseId, title, enabled, lessons, ...extrasOf(extras) };
}
