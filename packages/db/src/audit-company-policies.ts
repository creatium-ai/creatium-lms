import { type Deleted, deleted } from './audit-names.js';
import { count } from './audit-people.js';
import { fieldsOf, oneOf } from './audit-roles.js';

const PARTS = ['title', 'content', 'mustAccept'] as const;
export type CompanyPolicyPart = (typeof PARTS)[number];

export interface Published {
  policyVersion: string;
  /** Whether people who accepted an older version have to accept this one. */
  acceptAgain: 'yes' | 'no';
}

/** What an admin did with a policy, never its words, but the title of a deleted draft. Who accepted it is kept with the policy. */
export interface CompanyPoliciesAudit {
  'company_policy.created': Record<string, never>;
  'company_policy.published': Published;
  'company_policy.changed': { changed: CompanyPolicyPart[] };
  'company_policy.stopped': Record<string, never>;
  'company_policy.deleted': Deleted;
  'company_policy.people_exported': { lines: string };
}

export const COMPANY_POLICIES_DETAILS = {
  'company_policy.created': (): Record<string, never> => ({}),
  'company_policy.published': ({ policyVersion, acceptAgain }: Published): Published => ({
    policyVersion: count(policyVersion),
    acceptAgain: oneOf(['yes', 'no'], acceptAgain, 'whether to accept again'),
  }),
  'company_policy.changed': fieldsOf(PARTS),
  'company_policy.stopped': (): Record<string, never> => ({}),
  'company_policy.deleted': deleted,
  'company_policy.people_exported': ({ lines }: { lines: string }) => ({ lines: count(lines) }),
};

export const COMPANY_POLICIES_TARGETS = {
  'company_policy.created': 'company_policy',
  'company_policy.published': 'company_policy',
  'company_policy.changed': 'company_policy',
  'company_policy.stopped': 'company_policy',
  'company_policy.deleted': 'company_policy',
  'company_policy.people_exported': 'company_policy',
} as const;
