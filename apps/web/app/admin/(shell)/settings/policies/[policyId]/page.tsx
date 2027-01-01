import { CompanyPolicyParams } from '@open-lms/contracts';
import { fetchPolicy } from '../../../../../_api/company-policies';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { problemOf } from '../../../../_list/problem';
import type { AddressParams } from '../../../../_list/search-state';
import { PolicyGone, PolicyProblem } from '../_screen/PolicyGone';
import { PolicyScreen } from '../_screen/PolicyScreen';
import { loadPolicyPeople } from '../_state/people';

interface Props {
  params: Promise<{ policyId: string }>;
  searchParams: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('policies');

export default adminPage('policies', async (_context, props: Props | undefined) => {
  const [params, query] = await Promise.all([props?.params, props?.searchParams]);
  const asked = CompanyPolicyParams.safeParse({ id: params?.policyId });
  if (!asked.success) {
    return <PolicyGone />;
  }
  const { id } = asked.data;
  const answer = await fetchPolicy(id);
  if (!answer.ok) {
    return answer.kind === 'not_found' ? (
      <PolicyGone />
    ) : (
      <PolicyProblem problem={problemOf(answer)} />
    );
  }
  const policy = answer.data;
  // Nobody can have accepted a draft.
  const people = policy.version > 0 ? await loadPolicyPeople(id, query ?? {}) : null;
  return <PolicyScreen key={id} policy={policy} people={people} />;
});
