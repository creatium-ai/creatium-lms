import { adminPage, adminTitle } from '../../../../../_guard/admin-page';
import { NOT_YOURS, REPORTS } from '../../_copy';
import { ReportFormScreen } from '../../_screen/ReportFormScreen';
import { ReportGone, ReportProblem } from '../../_screen/ReportGone';
import { loadReport } from '../../_state/one';

interface Props {
  params: Promise<{ reportId: string }>;
}

export const generateMetadata = adminTitle('analytics', { name: REPORTS });

export default adminPage('analytics', async ({ me }, props: Props | undefined) => {
  const found = await loadReport((await props?.params)?.reportId);
  if (found.kind !== 'report') {
    return found.kind === 'gone' ? <ReportGone /> : <ReportProblem problem={found.problem} />;
  }
  const { report } = found;
  if (!report.mine) {
    return <ReportGone words={NOT_YOURS} />;
  }
  const groups = me.permissions.includes('people.read');
  return <ReportFormScreen key={report.id} report={report} groups={groups} />;
});
