import { and, asc, eq, inArray, lte } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { pendingImportCodes } from '../schema.js';
import { type Database } from '../sign-in.js';

const MAX_PENDING_IDS = 1000;

/** Records the outstanding setup in the same transaction as the new memberships. */
export async function recordPendingImportCodes(
  tx: Transaction,
  organisationId: string,
  personIds: readonly string[],
): Promise<void> {
  if (personIds.length) {
    await tx
      .insert(pendingImportCodes)
      .values(personIds.map((personId) => ({ organisationId, personId })))
      .onConflictDoNothing();
  }
}

/** Unresolved IDs through the cutoff, oldest first, in batches up to 1000. */
export async function listPendingImportCodeIds(
  db: Database,
  organisationId: string,
  before: Date,
  limit: number,
): Promise<string[]> {
  const take = Math.min(Math.floor(limit), MAX_PENDING_IDS);
  if (!(take > 0)) {
    return [];
  }
  const rows = await db
    .select({ personId: pendingImportCodes.personId })
    .from(pendingImportCodes)
    .where(
      and(
        eq(pendingImportCodes.organisationId, organisationId),
        lte(pendingImportCodes.createdAt, before),
      ),
    )
    .orderBy(asc(pendingImportCodes.createdAt), asc(pendingImportCodes.personId))
    .limit(take);
  return rows.map(({ personId }) => personId);
}

/** Clears only the specified pending setup after the caller has confirmed it. */
export async function clearPendingImportCodes(
  db: Database,
  organisationId: string,
  personIds: readonly string[],
): Promise<void> {
  if (personIds.length) {
    await db
      .delete(pendingImportCodes)
      .where(
        and(
          eq(pendingImportCodes.organisationId, organisationId),
          inArray(pendingImportCodes.personId, personIds),
        ),
      );
  }
}
