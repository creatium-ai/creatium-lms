import { CompanyPolicyParams } from '@open-lms/contracts';
import { fetchPolicyPeopleCsv } from '../../../../../../_api/company-policies';
import type { Me } from '../../../../../../_api/me';
import { adminData, type RouteParams } from '../../../../../_guard/admin-data';
import { csvAnswer, noFile } from '../../../../../_guard/csv-answer';

export const dynamic = 'force-dynamic';

const FORBIDDEN = 403;
const NOT_FOUND = 404;

async function exportPeople(
  _query: URLSearchParams,
  _me: Me,
  params: RouteParams,
): Promise<Response> {
  const asked = CompanyPolicyParams.safeParse({ id: (await params).policyId });
  return asked.success
    ? csvAnswer(await fetchPolicyPeopleCsv(asked.data.id), 'policy-people.csv')
    : noFile(NOT_FOUND);
}

export const GET = adminData('policies', exportPeople, () => noFile(FORBIDDEN));
