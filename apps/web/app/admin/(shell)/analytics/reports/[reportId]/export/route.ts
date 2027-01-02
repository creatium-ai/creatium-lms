import { SavedReportParams } from '@open-lms/contracts';
import type { Me } from '../../../../../../_api/me';
import { fetchReportCsv } from '../../../../../../_api/saved-reports';
import { adminData, type RouteParams } from '../../../../../_guard/admin-data';
import { csvAnswer, noFile } from '../../../../../_guard/csv-answer';

export const dynamic = 'force-dynamic';

const FORBIDDEN = 403;
const NOT_FOUND = 404;

async function exportReport(
  _query: URLSearchParams,
  _me: Me,
  params: RouteParams,
): Promise<Response> {
  const asked = SavedReportParams.safeParse({ id: (await params).reportId });
  return asked.success
    ? csvAnswer(await fetchReportCsv(asked.data.id), 'report.csv')
    : noFile(NOT_FOUND);
}

export const GET = adminData('analytics', exportReport, () => noFile(FORBIDDEN));
