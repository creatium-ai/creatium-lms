import { type Course, type CourseCategoryList } from '@open-lms/contracts';
import {
  coursesOfH5p,
  moduleTotals,
  videoFiles,
  type CourseCategoryRow,
  type CourseRow,
  type Database,
} from '@open-lms/db';
import { toCourse } from './course-shapes.js';
import { madeWith } from './link-shown.js';

/** Courses as their authors see them, each with its uploaded file or the counts of its modules. */
export async function describeCourses(
  db: Database,
  organisationId: string,
  courses: readonly CourseRow[],
): Promise<Course[]> {
  const ids = courses.flatMap(({ videoId }) => (videoId === null ? [] : [videoId]));
  const files = await videoFiles(db, organisationId, ids);
  const totals = await moduleTotals(db, courses);
  const packages = courses.filter(({ kind }) => kind === 'scorm').map(({ id }) => id);
  const h5p = await coursesOfH5p(db, organisationId, packages);
  return courses.map((row) => {
    const course = toCourse(row, files.get(row.videoId ?? ''), totals.get(row.id));
    return { ...course, content: madeWith(course.content, h5p.has(row.id) ? 'h5p' : undefined) };
  });
}

export async function describeCourse(db: Database, course: CourseRow): Promise<Course> {
  const [described] = await describeCourses(db, course.organisationId, [course]);
  return described;
}

/** Every category with its courses described, looking all their files and counts up at once. */
export async function describeCategories(
  db: Database,
  organisationId: string,
  categories: readonly CourseCategoryRow[],
): Promise<CourseCategoryList['items']> {
  const rows = categories.flatMap(({ courses }) => courses);
  const described = new Map(
    (await describeCourses(db, organisationId, rows)).map((course) => [course.id, course]),
  );
  return categories.map((category) => ({
    ...category,
    courses: category.courses.flatMap(({ id }) => described.get(id) ?? []),
  }));
}
