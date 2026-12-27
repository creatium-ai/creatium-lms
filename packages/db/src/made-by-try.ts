import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, type Transaction } from './audit.js';
import { inSmallLetters, sameId } from './same-id.js';
import { auditEvents } from './schema.js';

/**
 * The id of what one try of a page adds: the same person sending the same key again names the same
 * one. The company and the person are part of it, so a key sent by anybody else finds nothing.
 */
export const idOfTry = (kind: string, actor: AuditActor, key: string): string =>
  sameId(kind, actor.organisationId, actor.id ?? '', inSmallLetters(key));

/**
 * What the record says of an id. The record outlives what it is about, so `made` holds after a
 * deletion too. `others`: somebody else has done something with it since it was made.
 */
export async function recordOfTry(
  tx: Transaction,
  { organisationId, id }: AuditActor,
  targetType: string,
  targetId: string,
): Promise<{ made: boolean; others: boolean }> {
  const [row] = await tx
    .select({
      records: sql<number>`count(*)::int`,
      others: sql<number>`count(*) filter (where ${auditEvents.actorId} is distinct from ${id})::int`,
    })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.organisationId, organisationId),
        eq(auditEvents.targetType, targetType),
        eq(auditEvents.targetId, targetId),
      ),
    );
  return { made: row.records > 0, others: row.others > 0 };
}
