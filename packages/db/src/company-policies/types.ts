import { type GroupListPosition } from '../groups/types.js';
import { type StoredPageDoc } from '../schema/lesson-pages.js';

/** The words themselves, as a page or as plain text, or the address of the page that has them. */
export type PolicyContent =
  | { kind: 'page'; doc: StoredPageDoc }
  | { kind: 'text'; text: string }
  | { kind: 'link'; url: string };

export interface NewCompanyPolicy {
  title: string;
  content: PolicyContent;
  mustAccept: boolean;
  publish: boolean;
}

export interface CompanyPolicyChanges extends NewCompanyPolicy {
  revision: number;
  acceptAgain?: boolean;
}

export interface CompanyPolicyRow {
  id: string;
  title: string;
  content: PolicyContent;
  mustAccept: boolean;
  version: number;
  revision: number;
  publishedAt: Date | null;
  /** Since when it is no longer used. */
  stoppedAt: Date | null;
  accepted: number;
  people: number;
}

/**
 * `changed`: somebody else changed it meanwhile. `say_accept_again`: new words of a policy people
 * must accept, without whether they have to accept it again. `published`: only a draft is deleted.
 * `draft`: only a published one is stopped. `stopped`: it is no longer used, so it stays as it is.
 */
export type CompanyPolicyRefusal =
  | 'not_allowed'
  | 'not_found'
  | 'too_many'
  | 'made_otherwise'
  | 'changed'
  | 'say_accept_again'
  | 'published'
  | 'draft'
  | 'stopped'
  | 'busy';

export interface CompanyPolicyRefused {
  ok: false;
  refused: CompanyPolicyRefusal;
}
export type CompanyPolicyOutcome = { ok: true; policy: CompanyPolicyRow } | CompanyPolicyRefused;

export interface PolicyPersonRow {
  id: string;
  name: string | null;
  email: string;
  acceptedAt: Date | null;
  acceptedVersion: number | null;
  /** They can no longer sign in. Only listed `withLeft`. */
  hasLeft: boolean;
}

export interface PolicyPeopleFilter {
  accepted?: boolean;
  /** Also those who accepted it once and have left since. */
  withLeft?: boolean;
  limit: number;
  after?: GroupListPosition;
}

export interface OpenPolicyRow {
  id: string;
  title: string;
  version: number;
  content: PolicyContent;
}

export interface MyPolicyRow {
  id: string;
  title: string;
  url: string | null;
  version: number;
  acceptedAt: Date | null;
  acceptedVersion: number | null;
}
