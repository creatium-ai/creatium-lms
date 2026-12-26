import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from './audit.js';
import { type ContextFieldName } from './audit-context.js';
import { contextPolicies } from './schema.js';
import { type Database } from './sign-in.js';

export interface ContextPolicyWanted {
  itemId: string;
  allowedFields: ContextFieldName[];
  /** What the admin saw before. Left out, the list is replaced whatever it is now. */
  was?: ContextFieldName[];
}
export type ContextPolicySaved = Pick<
  typeof contextPolicies.$inferSelect,
  'allowedFields' | 'updatedAt'
>;

const policyOf = (organisationId: string, itemId: string) =>
  and(eq(contextPolicies.organisationId, organisationId), eq(contextPolicies.itemId, itemId));

// With no row there is nothing to lock, so an empty one, which also allows nothing, is made first.
// Two first saves then queue, and the second reads what the first one left.
async function lockedFields(
  tx: Transaction,
  organisationId: string,
  itemId: string,
): Promise<ContextFieldName[]> {
  await tx
    .insert(contextPolicies)
    .values({ organisationId, itemId, allowedFields: [] })
    .onConflictDoNothing();
  const [row] = await tx
    .select({ allowedFields: contextPolicies.allowedFields })
    .from(contextPolicies)
    .where(policyOf(organisationId, itemId))
    .for('update');
  return row.allowedFields;
}

const sameFields = (a: ContextFieldName[], b: ContextFieldName[]): boolean =>
  a.length === b.length && a.every((field) => b.includes(field));

/**
 * Creates or replaces the item's policy in the actor's organisation, and records who changed it
 * and what was allowed before and after in the same transaction. Saving the same fields again, in
 * any order, records nothing. Such a save is never refused, whatever `was` says: it can be the same
 * one again, after an answer that got lost.
 */
export function saveContextPolicy(
  db: Database,
  actor: AuditActor,
  { itemId, allowedFields, was }: ContextPolicyWanted,
): Promise<ContextPolicySaved | 'changed_meanwhile'> {
  const { organisationId } = actor;
  return db.transaction(async (tx) => {
    const previousAllowedFields = await lockedFields(tx, organisationId, itemId);
    const known = [was ?? previousAllowedFields, allowedFields];
    if (!known.some((one) => sameFields(one, previousAllowedFields))) {
      return 'changed_meanwhile';
    }
    const [saved] = await tx
      .update(contextPolicies)
      .set({ allowedFields, updatedAt: sql`now()` })
      .where(policyOf(organisationId, itemId))
      .returning({
        allowedFields: contextPolicies.allowedFields,
        updatedAt: contextPolicies.updatedAt,
      });
    if (!sameFields(previousAllowedFields, saved.allowedFields)) {
      await recordAudit(tx, actor, {
        action: 'context_policy.updated',
        targetId: itemId,
        details: { allowedFields: saved.allowedFields, previousAllowedFields },
      });
    }
    return saved;
  });
}
