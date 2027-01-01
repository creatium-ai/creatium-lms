import { fetchReports } from '../../../../_api/saved-reports';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { REPORTS } from './_copy';
import { ReportsScreen } from './_screen/ReportsScreen';

export const generateMetadata = adminTitle('analytics', { name: REPORTS });

export default adminPage('analytics', async () => {
  const answer = await fetchReports();
  return <ReportsScreen view={answer.ok ? answer.data : { problem: problemOf(answer) }} />;
});
