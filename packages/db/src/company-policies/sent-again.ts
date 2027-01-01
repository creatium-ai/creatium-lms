import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { companyPolicies } from '../schema.js';
import { partsChanged } from './parts.js';
import { type CompanyPolicyChanges, type CompanyPolicyRow } from './types.js';

/**
 * Whether the last change was this very save: its answer was lost, so it is sent again. Then the
 * policy is as its sender wants it, and they are not told that somebody else changed it.
 */
export async function isSaved(
  tx: Transaction,
  organisationId: string,
  now: CompanyPolicyRow,
  given: CompanyPolicyChanges,
): Promise<boolean> {
  const isNext = now.revision === given.revision + 1 && now.version > 0 === given.publish;
  if (!isNext || partsChanged(now, given).length > 0) {
    return false;
  }
  if (given.acceptAgain === undefined) {
    return true;
  }
  const [{ acceptFrom }] = await tx
    .select({ acceptFrom: companyPolicies.acceptFrom })
    .from(companyPolicies)
    .where(and(eq(companyPolicies.id, now.id), eq(companyPolicies.organisationId, organisationId)));
  return (acceptFrom === now.version) === given.acceptAgain;
}
