import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { videos } from '../schema.js';
import { AT_REST } from './uploads.js';

/** Hands the open uploads of a course that is being deleted to the sweep. The caller holds it. */
export async function endUploadsOf(tx: Transaction, courseId: string): Promise<void> {
  await tx
    .update(videos)
    .set({ state: 'deleting' })
    .where(and(eq(videos.courseId, courseId), AT_REST));
}
