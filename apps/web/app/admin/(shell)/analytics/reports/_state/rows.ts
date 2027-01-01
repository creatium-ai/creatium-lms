import 'server-only';
import { ReportRowsQuery, type ReportRow } from '@open-lms/contracts';
import { fetchReportRows } from '../../../../../_api/saved-reports';
import { loadPage, type PageLoad } from '../../../../_list/load-page';
import { readParam, type AddressParams } from '../../../../_list/search-state';
import type { ReportState } from './address';

const PAGE_SIZE = 50;

export type RowsView = PageLoad<ReportState, ReportRow>;

/** The page of the report that the address asks for. */
export function loadRows(id: string, params: AddressParams): Promise<RowsView> {
  const state = { after: readParam(ReportRowsQuery.shape.cursor, params.after) };
  return loadPage(state, ({ after }) =>
    fetchReportRows(id, { limit: String(PAGE_SIZE), ...(after !== null && { cursor: after }) }),
  );
}
