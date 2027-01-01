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

const HEADER = ['Name', 'Email', 'Policy', 'Accepted', 'Version accepted', 'Accepted on (UTC)'];

/** Everybody who is asked, whether they accepted the policy, and when. Never a part of them. */
export async function policyPeopleCsv(
  db: Database,
  actor: AuditActor,
  policyId: string,
): Promise<string> {
  const { organisationId } = actor;
  const policy = await findCompanyPolicy(db, organisationId, policyId);
  if (!policy) {
    throw new ApiError('not_found', 'There is no such policy');
  }
  const limit = AUDIT_LIMITS.exportRows;
  const { people, next } = await listPolicyPeople(db, { organisationId, policyId }, { limit });
  if (next) {
    throw new ApiError('query_too_broad', `One file holds up to ${limit} people.`);
  }
  const csv = toCsv(
    HEADER,
    people.map(({ name, email, acceptedAt, acceptedVersion }) => [
      name,
      email,
      policy.title,
      acceptedAt ? 'Yes' : 'Not yet',
      acceptedVersion === null ? '' : String(acceptedVersion),
      acceptedAt?.toISOString() ?? '',
    ]),
  );
  await recordPolicyPeopleExport(db, actor, policyId, people.length);
  return csv;
}
