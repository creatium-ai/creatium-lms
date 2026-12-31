import { and, eq } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { companyPolicies } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changingPolicies, refused } from './hold.js';
import { findCompanyPolicy } from './read.js';
import { type CompanyPolicyRefused } from './types.js';

/** Deletes a draft as its sender saw it. A policy that was ever published stays, with its answers. */
export const deleteCompanyPolicyDraft = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { id, revision }: { id: string; revision: number },
): Promise<{ ok: true } | CompanyPolicyRefused> =>
  changingPolicies<{ ok: true }>(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const draft = await findCompanyPolicy(tx, organisationId, id);
    if (!draft) {
      return refused('not_found');
    }
    if (draft.version > 0) {
      return refused('published');
    }
    if (draft.revision !== revision) {
      return refused('changed');
    }
    await tx
      .delete(companyPolicies)
      .where(
        and(
          eq(companyPolicies.id, id),
          eq(companyPolicies.organisationId, organisationId),
          eq(companyPolicies.version, 0),
        ),
      );
    const details = { name: draft.title };
    await recordAudit(tx, actor, { action: 'company_policy.deleted', targetId: id, details });
    return { ok: true };
  });
