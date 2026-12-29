import 'server-only';
import { fetchAuditCsv } from '../../../../../_api/audit-events';
import { csvAnswer } from '../../../../_guard/csv-answer';
import { paramsOf } from '../../../../_list/search-state';
import { parseAuditState, toApiFilters } from '../_state/address';

/** The records the page's address stands for, as a file; a failure is its status and no more. */
export async function exportCsv(params: URLSearchParams): Promise<Response> {
  const state = parseAuditState(paramsOf(params));
  return csvAnswer(await fetchAuditCsv(toApiFilters(state)), 'audit-log.csv');
}
