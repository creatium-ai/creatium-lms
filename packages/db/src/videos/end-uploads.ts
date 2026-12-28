import { and, eq, inArray, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { videos } from '../schema.js';
import { AT_REST, COMPLETING_LEASE, OPEN_STATES } from './uploads.js';

/**
 * Hands the open uploads of a course that is deleted, or given something else to open, to the sweep.
 * The caller holds the course.
 *
 * Also one that is being completed: it would take the place of what was saved since, or of what the
 * course gets once it is restored. Its file may still be written then, so the sweep waits
 * until the time to complete it is over.
 */
export async function endUploadsOf(tx: Transaction, courseId: string): Promise<void> {
  const { expiresAt } = videos;
  await tx
    .update(videos)
    .set({
      state: 'deleting',
      expiresAt: sql`case when ${AT_REST} then ${expiresAt} else ${expiresAt} + ${COMPLETING_LEASE} end`,
    })
    .where(and(eq(videos.courseId, courseId), inArray(videos.state, OPEN_STATES)));
}
