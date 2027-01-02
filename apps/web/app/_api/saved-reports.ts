import 'server-only';
import {
  ReportRows,
  SavedReport,
  SavedReports,
  type NewSavedReportBody,
  type ReportEmailBody,
  type SavedReportChangesBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi } from './admin-call';
import { callApiFile } from './call-file';

const REPORTS = '/saved-reports';
// What a person does with their own goes here. The API checks what they may read.
const MINE = '/me/saved-reports';
const one = (id: string): string => `${REPORTS}/${encodeURIComponent(id)}`;
const mine = (id: string): string => `${MINE}/${encodeURIComponent(id)}`;

export const fetchReports = () => callAdminApi({ path: REPORTS, shape: SavedReports });

export const fetchReport = (id: string) => callAdminApi({ path: one(id), shape: SavedReport });

export const fetchReportRows = (id: string, query: { cursor?: string; limit: string }) =>
  callAdminApi({ path: `${one(id)}/rows`, query, shape: ReportRows });

export const fetchReportCsv = (id: string) =>
  callApiFile({ method: 'GET', path: `${one(id)}/export` });

export const createReport = (body: NewSavedReportBody) =>
  callAdminApi({ method: 'POST', path: MINE, body, shape: SavedReport });

export const changeReport = (id: string, body: SavedReportChangesBody) =>
  callAdminApi({ method: 'PUT', path: mine(id), body, shape: SavedReport });

export const changeReportEmail = (id: string, body: ReportEmailBody) =>
  callAdminApi({ method: 'PUT', path: `${mine(id)}/email`, body, shape: SavedReport });

export const deleteReport = (id: string, revision: number) =>
  callAdminApi({
    method: 'DELETE',
    path: mine(id),
    query: { revision: String(revision) },
    shape: z.null(),
  });
