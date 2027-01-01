import { reportPath } from '../_copy';

/** Which page of a report is shown. It lives in the address. */
export interface ReportState {
  after: string | null;
}

export const rowsHref = (id: string, { after }: ReportState): string =>
  after === null ? reportPath(id) : `${reportPath(id)}?${new URLSearchParams({ after })}`;
