import { type Transaction } from '../audit.js';
import { changeInTurn } from '../change-in-turn.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { type Database } from '../sign-in.js';
import { type CompanyPolicyRefusal, type CompanyPolicyRefused } from './types.js';

export const refused = (reason: CompanyPolicyRefusal): CompanyPolicyRefused => ({
  ok: false,
  refused: reason,
});

/** One change of what policies a company has, after any other. Accepting does not wait. */
export const changingPolicies = <T>(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  change: (tx: Transaction) => Promise<T | CompanyPolicyRefused>,
): Promise<T | CompanyPolicyRefused> => changeInTurn(db, actor, policy, 'company_policies', change);
