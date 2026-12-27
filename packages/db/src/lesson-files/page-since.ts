import { and, eq, gt } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { lessonFiles, lessonPages } from '../schema.js';

/**
 * Whether someone wrote on this page after the file for its place was uploaded: whoever sent the
 * file has not seen that text, and it would be lost. A page is written on in place, so neither its
 * course nor its item of the library says so. Held, so that nobody writes on it before the end.
 */
export async function isWrittenSince(
  tx: Transaction,
  { pageId, fileId }: { pageId: string; fileId: string },
): Promise<boolean> {
  const { id, revision, updatedAt } = lessonPages;
  const [page] = await tx
    .select({ id })
    .from(lessonPages)
    .innerJoin(lessonFiles, eq(lessonFiles.id, fileId))
    // The first revision is the page as it was put there, which the course does say.
    .where(and(eq(id, pageId), gt(revision, 1), gt(updatedAt, lessonFiles.createdAt)))
    .for('share', { of: lessonPages });
  return page !== undefined;
}
