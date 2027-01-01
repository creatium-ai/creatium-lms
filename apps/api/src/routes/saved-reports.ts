import {
  NewSavedReportBody,
  ReportEmailBody,
  ReportRows,
  ReportRowsQuery,
  SAVED_REPORT_LIMITS,
  SavedReport,
  SavedReportChangesBody,
  SavedReportParams,
  SavedReports,
  SavedReportSeen,
} from '@open-lms/contracts';
import {
  changeSavedReport,
  createSavedReport,
  deleteSavedReport,
  emailSavedReport,
  findSavedReport,
  listSavedReports,
  recordReportFile,
  type Database,
  type SavedReportRow,
  type UnitScope,
} from '@open-lms/db';
import { z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { overUnits } from '../http/access.js';
import { CSV_TYPE, sendCsv } from '../http/csv.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { refusalOf, reportOr, toReport, toSummary } from '../saved-reports/answer.js';
import { reportPlaceOf } from '../saved-reports/cursor.js';
import {
  emailsFewer,
  givesCodeRoles,
  mayKeepReports,
  readerFrom,
  readerHere,
} from '../saved-reports/reader.js';
import { reportFile, reportPage } from '../saved-reports/rows.js';

const REPORTS = '/saved-reports';
const REPORT = '/saved-reports/:id';
// For everyone who is signed in, as what is theirs. The change itself asks what they may read.
const MY_REPORTS = '/me/saved-reports';
const MY_REPORT = '/me/saved-reports/:id';
const access = overUnits('progress.read');
const limits = SAVED_REPORT_LIMITS;

/** A report the caller may open. Any other is answered like one that nobody has. */
async function found(
  db: Database,
  { principal, scope }: { principal: Principal; scope: UnitScope },
  id: string,
): Promise<SavedReportRow> {
  const report = await findSavedReport(db, readerFrom(principal, scope), id);
  if (!report) {
    throw refusalOf('not_found');
  }
  return report;
}

function registerReports(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: REPORTS,
    access,
    response: SavedReports,
    handler: async ({ principal, scope }) => ({
      items: (await listSavedReports(db(), readerFrom(principal, scope))).map(toSummary),
      canCreate: mayKeepReports(principal),
    }),
  });

  api.route({
    method: 'post',
    path: MY_REPORTS,
    access: 'signed-in',
    body: NewSavedReportBody,
    response: SavedReport,
    status: 201,
    handler: async ({ principal, requestId, body }) => {
      const actor = actorOf(principal, requestId);
      const asked = { ...body, limits };
      return reportOr(await createSavedReport(db(), actor, readerHere(principal), asked));
    },
  });
}

function registerReport(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: REPORT,
    access,
    params: SavedReportParams,
    response: SavedReport,
    handler: async ({ principal, scope, params }) => {
      const report = await found(db(), { principal, scope }, params.id);
      return {
        ...toReport(report, mayKeepReports(principal)),
        ...(emailsFewer(principal, report) && { emailsFewer: true as const }),
      };
    },
  });

  /** Only who made it. */
  api.route({
    method: 'put',
    path: MY_REPORT,
    access: 'signed-in',
    params: SavedReportParams,
    body: SavedReportChangesBody,
    response: SavedReport,
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      const asked = { ...body, id: params.id, limits };
      return reportOr(await changeSavedReport(db(), actor, readerHere(principal), asked));
    },
  });
}

function registerDeletion(api: Api, db: () => Database): void {
  /** Who made it, and for a shared one also who manages the company's settings. */
  api.route({
    method: 'delete',
    path: MY_REPORT,
    access: 'signed-in',
    params: SavedReportParams,
    query: SavedReportSeen,
    response: z.null(),
    status: 204,
    handler: async ({ principal, requestId, params, query: { revision } }) => {
      const actor = actorOf(principal, requestId);
      const asked = { id: params.id, revision };
      const outcome = await deleteSavedReport(db(), actor, readerHere(principal), asked);
      if (!outcome.ok) {
        throw refusalOf(outcome.refused);
      }
      return null;
    },
  });
}

function registerEmail(api: Api, db: () => Database): void {
  /** For the caller alone. Each email asks anew what they may see. */
  api.route({
    method: 'put',
    path: '/me/saved-reports/:id/email',
    access: 'signed-in',
    params: SavedReportParams,
    body: ReportEmailBody,
    response: SavedReport,
    handler: async ({ principal, requestId, params: { id }, body: { every } }) => {
      const codeRoles = givesCodeRoles(principal);
      const wanted = { id, every, limit: limits.emails, codeRoles };
      const actor = actorOf(principal, requestId);
      return reportOr(await emailSavedReport(db(), actor, readerHere(principal), wanted));
    },
  });
}

/** What it says now, for whoever asks: on the screen and as a file. */
function registerRows(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/saved-reports/:id/rows',
    access,
    params: SavedReportParams,
    query: ReportRowsQuery,
    response: ReportRows,
    handler: async ({ principal, scope, params, query: { cursor, limit } }) => {
      const report = await found(db(), { principal, scope }, params.id);
      const after = await reportPlaceOf(db(), principal.organisationId, cursor);
      return reportPage(db(), { scope, report }, { limit, after });
    },
  });

  api.route({
    method: 'get',
    path: '/saved-reports/:id/export',
    access,
    params: SavedReportParams,
    response: z.string(),
    sends: [CSV_TYPE],
    statuses: [200],
    send: (csv, _req, res) => Promise.resolve(sendCsv(res, 'report.csv', csv)),
    cacheControl: 'no-store',
    noHead: true,
    handler: async ({ principal, scope, requestId, params }) => {
      const report = await found(db(), { principal, scope }, params.id);
      const { csv, rows } = await reportFile(db(), scope, report);
      await recordReportFile(db(), actorOf(principal, requestId), report.id, rows);
      return csv;
    },
  });
}

/** Progress reports that people keep and share, for whoever reads the progress of some people. */
export function registerSavedReportRoutes(api: Api, db: () => Database): void {
  registerReports(api, db);
  registerReport(api, db);
  registerDeletion(api, db);
  registerEmail(api, db);
  registerRows(api, db);
}
