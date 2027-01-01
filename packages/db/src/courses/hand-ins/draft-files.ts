import { and, eq, inArray, isNull } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { handInFiles } from '../../schema.js';
import { type AttemptOwner } from '../progress.js';

/** The files of an attempt that were not handed in yet. */
export const waitingAt = ({ organisationId, attemptId }: AttemptOwner) =>
  and(
    eq(handInFiles.organisationId, organisationId),
    eq(handInFiles.attemptId, attemptId),
    isNull(handInFiles.handInId),
  );

/** What a new version takes along. The attempt is held, so none comes or goes meanwhile. */
export const handInDrafts = (tx: Transaction, owner: AttemptOwner) => ({
  /** Whether every one of these waits here. */
  has: async (files: readonly string[]): Promise<boolean> => {
    const wanted = new Set(files.map((id) => id.toLowerCase()));
    return (
      wanted.size === 0 ||
      (await tx.$count(
        handInFiles,
        and(waitingAt(owner), inArray(handInFiles.id, [...wanted])),
      )) === wanted.size
    );
  },
  /** Ties these to the version for good, and throws the others away. */
  handIn: async (handInId: string, files: readonly string[]): Promise<void> => {
    if (files.length > 0) {
      await tx
        .update(handInFiles)
        .set({ handInId })
        .where(and(waitingAt(owner), inArray(handInFiles.id, [...files])));
    }
    await tx.delete(handInFiles).where(waitingAt(owner));
  },
});
