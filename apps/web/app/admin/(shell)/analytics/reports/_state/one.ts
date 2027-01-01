import 'server-only';
import { SavedReportParams, type SavedReport } from '@open-lms/contracts';
import { fetchReport } from '../../../../../_api/saved-reports';
import { problemOf, type ListProblem } from '../../../../_list/problem';

export type OneReport =
  | { kind: 'report'; report: SavedReport }
  | { kind: 'gone' }
  | { kind: 'problem'; problem: ListProblem };

/** The report an address names, as this person may open it. */
export async function loadReport(reportId: string | undefined): Promise<OneReport> {
  const asked = SavedReportParams.safeParse({ id: reportId });
  if (!asked.success) {
    return { kind: 'gone' };
  }
  const answer = await fetchReport(asked.data.id);
  if (answer.ok) {
    return { kind: 'report', report: answer.data };
  }
  return answer.kind === 'not_found'
    ? { kind: 'gone' }
    : { kind: 'problem', problem: problemOf(answer) };
}
