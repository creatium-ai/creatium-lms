import { and, desc, eq, isNotNull, type SQL } from 'drizzle-orm';
import { type CreatiumCourseRow } from './creatium-courses.js';
import { creatiumCourses } from './schema.js';
import { type Database } from './sign-in.js';

const LISTED = 20;

const inTheLms = and(
  eq(creatiumCourses.status, 'ready'),
  isNotNull(creatiumCourses.courseId),
  isNotNull(creatiumCourses.lessonId),
);

const listed = (db: Database, organisationId: string, which: SQL | undefined) =>
  db
    .select()
    .from(creatiumCourses)
    .where(and(eq(creatiumCourses.organisationId, organisationId), which))
    .orderBy(desc(creatiumCourses.createdAt))
    .limit(LISTED);

/** What one person asked for, newest first. */
export const listCreatiumCourses = (
  db: Database,
  organisationId: string,
  askedBy: string,
): Promise<CreatiumCourseRow[]> => listed(db, organisationId, eq(creatiumCourses.askedBy, askedBy));

/** Every course of the organisation that Creatium made and that is still in the LMS. */
export const listMadeByCreatium = (
  db: Database,
  organisationId: string,
): Promise<CreatiumCourseRow[]> => listed(db, organisationId, inTheLms);

/** The lesson at Creatium behind a course, when it has one. */
export async function creatiumLessonOf(
  db: Database,
  organisationId: string,
  courseId: string,
): Promise<string | undefined> {
  const [made] = await listed(
    db,
    organisationId,
    and(inTheLms, eq(creatiumCourses.courseId, courseId)),
  );
  return made?.lessonId ?? undefined;
}
