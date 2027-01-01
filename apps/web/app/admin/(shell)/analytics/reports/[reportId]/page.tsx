import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import type { AddressParams } from '../../../../_list/search-state';
import { REPORTS } from '../_copy';
import { ReportGone, ReportProblem } from '../_screen/ReportGone';
import { ReportScreen } from '../_screen/ReportScreen';
import { loadReport } from '../_state/one';
import { loadRows } from '../_state/rows';

interface Props {
  params: Promise<{ reportId: string }>;
  searchParams: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('analytics', { name: REPORTS });

export default adminPage('analytics', async (_context, props: Props | undefined) => {
  const [params, query] = await Promise.all([props?.params, props?.searchParams]);
  const found = await loadReport(params?.reportId);
  if (found.kind !== 'report') {
    return found.kind === 'gone' ? <ReportGone /> : <ReportProblem problem={found.problem} />;
  }
  const { report } = found;
  const rows = await loadRows(report.id, query ?? {});
  return <ReportScreen key={report.id} report={report} rows={rows} />;
});
