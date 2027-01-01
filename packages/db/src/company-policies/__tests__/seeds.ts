import { type PeopleActor, type PeoplePolicy } from '../../people/types.js';
import { policy } from '../../__tests__/people.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { changeCompanyPolicy, createCompanyPolicy } from '../change.js';
import {
  type CompanyPolicyChanges,
  type CompanyPolicyRow,
  type NewCompanyPolicy,
} from '../types.js';

/** Whoever may change the company's settings: in these tests an IT admin. */
export const RULES: PeoplePolicy = {
  ...policy('people'),
  mayAct: (roles) => roles.includes('it_admin'),
};
export const LIMIT = 3;

export const newPolicy = (more: Partial<NewCompanyPolicy> = {}) => ({
  title: 'Code of conduct',
  content: { kind: 'text', text: 'Be kind.' } as const,
  mustAccept: true,
  publish: true,
  key: crypto.randomUUID(),
  limit: LIMIT,
  ...more,
});

export async function madePolicy(
  db: TestDb,
  actor: PeopleActor,
  more: Partial<NewCompanyPolicy> = {},
): Promise<CompanyPolicyRow> {
  const made = await createCompanyPolicy(db, actor, RULES, newPolicy(more));
  if (!made.ok) {
    throw new Error(made.refused);
  }
  return made.policy;
}

/** Saves the policy as it was read, with these changes. */
export const save = (
  db: TestDb,
  actor: PeopleActor,
  { id, title, content, mustAccept, revision }: CompanyPolicyRow,
  changes: Partial<CompanyPolicyChanges>,
) =>
  changeCompanyPolicy(db, actor, RULES, {
    ...{ id, title, content, mustAccept, revision, publish: true },
    ...changes,
  });

export const TEXT = (text: string) => ({ kind: 'text', text }) as const;
