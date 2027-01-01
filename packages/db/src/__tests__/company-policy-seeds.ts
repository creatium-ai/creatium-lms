import {
  companyPolicies,
  companyPolicyAcceptances,
  companyPolicyVersions,
  type users,
} from '../schema.js';
import { type TestDb } from './test-db.js';

type Given = Partial<typeof companyPolicies.$inferInsert> & {
  /** Everybody who accepted the first version. */
  acceptedBy?: (typeof users.$inferSelect)['id'][];
};

/** A policy that is published once, and who accepted it. */
export async function seedCompanyPolicy(
  db: TestDb,
  organisationId: string,
  { acceptedBy = [], ...given }: Given = {},
): Promise<string> {
  const words = { title: 'Code of conduct', body: 'Be kind.', url: null, doc: null };
  const [policy] = await db
    .insert(companyPolicies)
    .values({ organisationId, ...words, version: 1, acceptFrom: 1, ...given })
    .returning();
  const { id: policyId, title, body, url, doc, version } = policy;
  if (version > 0) {
    await db
      .insert(companyPolicyVersions)
      .values({ policyId, version, organisationId, title, body, url, doc });
  }
  for (const userId of acceptedBy) {
    await db.insert(companyPolicyAcceptances).values({ organisationId, userId, policyId, version });
  }
  return policyId;
}
