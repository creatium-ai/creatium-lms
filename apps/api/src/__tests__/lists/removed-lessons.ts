import { sql, type SQL } from 'drizzle-orm';
import { schema } from '@open-lms/db';
import { LINK_CONTENT } from '@open-lms/db/testing';
import { momentOf, nameOf, ROWS } from './alike.js';
import { type ListedCompany } from './company.js';

const YESTERDAY = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

/** The moments of the other rows, but a day ago: a lesson can be brought back for thirty days. */
export const removedMomentOf = (index: number): string =>
  momentOf(index).replace(/^[^T]+/, YESTERDAY);

/** Lessons that were taken out of the course, and the module they can come back into. */
export async function seedRemovedLessons({ world, organisationId, course }: ListedCompany) {
  const { courseItems, courseModules } = schema;
  const place = { organisationId, courseId: course, position: 0 };
  await world.db.insert(courseModules).values({ ...place, title: 'Start' });
  const rows = Array.from({ length: ROWS }, (_, i) => ({
    ...LINK_CONTENT,
    ...place,
    title: nameOf(i),
    removedAt: sql`${removedMomentOf(i)}::timestamptz`,
  }));
  await world.db.insert(courseItems).values(rows);
}

/** Somebody brings the lesson back. */
export const bringBack = (id: string, { course }: ListedCompany): SQL => sql`
  update course_items set removed_at = null,
    module_id = (select id from course_modules where course_id = ${course})
  where id = ${id}`;
