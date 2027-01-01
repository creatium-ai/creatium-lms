import { and, eq } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { companyPolicies } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changingPolicies, refused } from './hold.js';
import { findCompanyPolicy } from './read.js';
import { type CompanyPolicyOutcome } from './types.js';

/**
 * From now on nobody reads or accepts this published policy, and it leaves room for another one.
 * Its versions and who accepted them stay. Stopping it twice is stopping it once.
 */
export const stopCompanyPolicy = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { id, revision }: { id: string; revision: number },
): Promise<CompanyPolicyOutcome> =>
  changingPolicies(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const before = await findCompanyPolicy(tx, organisationId, id);
    if (!before) {
      return refused('not_found');
    }
    if (before.stoppedAt) {
      return { ok: true, policy: before };
    }
    if (before.version === 0) {
      return refused('draft');
    }
    if (before.revision !== revision) {
      return refused('changed');
    }
    const stopped = { stoppedAt: new Date(), revision: revision + 1 };
    await tx
      .update(companyPolicies)
      .set(stopped)
      .where(and(eq(companyPolicies.id, id), eq(companyPolicies.organisationId, organisationId)));
    await recordAudit(tx, actor, { action: 'company_policy.stopped', targetId: id, details: {} });
    return { ok: true, policy: { ...before, ...stopped } };
  });
