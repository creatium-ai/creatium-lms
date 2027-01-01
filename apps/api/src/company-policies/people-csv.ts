import { AUDIT_LIMITS } from '@open-lms/contracts';
import {
  findCompanyPolicy,
  listPolicyPeople,
  recordPolicyPeopleExport,
  type AuditActor,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { toCsv } from '../http/csv.js';

const HEADER = [
  ...['Name', 'Email', 'Policy', 'Accepted', 'Version accepted', 'Accepted on (UTC)'],
  'Has left',
];

/**
 * Everybody who can sign in, whether they accepted the policy, and when, with those who accepted it
 * and have left since. Never a part of them.
 */
export async function policyPeopleCsv(
  db: Database,
  actor: AuditActor,
  policyId: string,
  limit: number = AUDIT_LIMITS.exportRows,
): Promise<string> {
  const { organisationId } = actor;
  const policy = await findCompanyPolicy(db, organisationId, policyId);
  if (!policy) {
    throw new ApiError('not_found', 'There is no such policy');
  }
  const isAsked = policy.mustAccept && policy.stoppedAt === null;
  const of = { organisationId, policyId };
  const { people, next } = await listPolicyPeople(db, of, { limit, withLeft: true });
  if (next) {
    throw new ApiError('query_too_broad', `One file holds up to ${limit} people.`);
  }
  const notAccepted = isAsked ? 'Not yet' : 'Not asked';
  const csv = toCsv(
    HEADER,
    people.map(({ name, email, acceptedAt, acceptedVersion, hasLeft }) => [
      name,
      email,
      policy.title,
      acceptedAt ? 'Yes' : notAccepted,
      acceptedVersion === null ? '' : String(acceptedVersion),
      acceptedAt?.toISOString() ?? '',
      hasLeft ? 'Yes' : '',
    ]),
  );
  await recordPolicyPeopleExport(db, actor, policyId, people.length);
  return csv;
}
