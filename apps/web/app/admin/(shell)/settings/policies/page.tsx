import { fetchPolicies } from '../../../../_api/company-policies';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { PoliciesScreen } from './_screen/PoliciesScreen';

export const generateMetadata = adminTitle('policies');

export default adminPage('policies', async ({ entry }) => {
  const answer = await fetchPolicies();
  return (
    <PoliciesScreen
      entry={entry}
      view={answer.ok ? { items: answer.data.items } : { problem: problemOf(answer) }}
    />
  );
});
