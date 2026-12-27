import { and, eq } from 'drizzle-orm';
import { type AuditActor, type Transaction } from './audit.js';
import { inSmallLetters, sameId } from './same-id.js';
import { auditEvents } from './schema.js';

/**
 * The id of what one try of a page adds: the same person sending the same key again names the same
 * one. The company and the person are part of it, so a key sent by anybody else finds nothing.
 */
export const idOfTry = (kind: string, actor: AuditActor, key: string): string =>
  sameId(kind, actor.organisationId, actor.id ?? '', inSmallLetters(key));

/** Whether the record knows the id. The record outlives what it is about, so also after deletion. */
export async function wasMade(
  tx: Transaction,
  { organisationId }: AuditActor,
  targetType: string,
  targetId: string,
): Promise<boolean> {
  const [row] = await tx
    .select({ id: auditEvents.id })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.organisationId, organisationId),
        eq(auditEvents.targetType, targetType),
        eq(auditEvents.targetId, targetId),
      ),
    )
    .limit(1);
  return row !== undefined;
}
