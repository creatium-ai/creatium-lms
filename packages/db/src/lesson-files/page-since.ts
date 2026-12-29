import { and, eq, gt, gte } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { holdPages } from '../lesson-pages/hold.js';
import { lessonFiles, lessonPages } from '../schema.js';

/**
 * Whether someone wrote on this page after the file for its place was uploaded: whoever sent the
 * file has not seen that text, and it would be lost. A page is written on in place, so neither its
 * course nor its item of the library says so. At one and the same time counts as after it: that
 * asks for another upload at worst, and the other way text is lost.
 *
 * The page is held to the end, and before anything is asked: a save of it that is on its way is
 * waited for, and none comes after. Ask before the file is held. A course that is deleted for good
 * holds its pages first and then its files, and each could wait for the other.
 */
export async function isWrittenSince(
  tx: Transaction,
  { pageId, fileId }: { pageId: string; fileId: string },
): Promise<boolean> {
  const { id, revision, updatedAt } = lessonPages;
  await holdPages(tx, [pageId]);
  const [page] = await tx
    .select({ id })
    .from(lessonPages)
    .innerJoin(lessonFiles, eq(lessonFiles.id, fileId))
    // The first revision is the page as it was put there, which the course does say.
    .where(and(eq(id, pageId), gt(revision, 1), gte(updatedAt, lessonFiles.createdAt)));
  return page !== undefined;
}
