import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { type CourseRow } from '../courses/authoring.js';
import { notDeleted } from '../courses/not-deleted.js';
import { courseItems, courses, videos } from '../schema.js';
import { type Database } from '../sign-in.js';

/**
 * The course this file was uploaded to, while it plays it, to answer a completion that is asked for
 * again. A copy of that course plays the same file.
 */
export async function findAttachedCourse(
  db: Database,
  organisationId: string,
  videoId: string,
): Promise<CourseRow | undefined> {
  const [found] = await db
    .select({ course: courses })
    .from(courses)
    .innerJoin(videos, and(eq(videos.id, courses.videoId), eq(videos.courseId, courses.id)))
    .where(and(eq(videos.id, videoId), eq(courses.organisationId, organisationId), notDeleted));
  return found?.course;
}

/** The same for a file that was uploaded to a module or an item: the item that plays it. */
export async function findAttachedItem(
  db: Database,
  organisationId: string,
  videoId: string,
): Promise<{ course: CourseRow; itemId: string } | undefined> {
  const isInItem = and(
    eq(courseItems.id, videos.itemId),
    eq(courseItems.courseId, courses.id),
    eq(courseItems.videoId, videos.id),
    isNull(courseItems.removedAt),
  );
  // The only item of a course without modules has the course's own id.
  const isTheCourse = and(eq(courses.id, videos.itemId), eq(courses.videoId, videos.id));
  const [found] = await db
    .select({ course: courses, itemId: sql<string>`${videos.itemId}::text` })
    .from(videos)
    .innerJoin(courses, eq(courses.id, videos.courseId))
    .leftJoin(courseItems, isInItem)
    .where(
      and(
        eq(videos.id, videoId),
        eq(videos.organisationId, organisationId),
        notDeleted,
        or(eq(courseItems.id, videos.itemId), isTheCourse),
      ),
    );
  return found;
}
