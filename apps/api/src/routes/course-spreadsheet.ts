import {
  IMPORT_MEDIA_TYPE,
  SpreadsheetCheckResponse,
  SpreadsheetImportResponse,
  SpreadsheetQuery,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { checkCourses } from '../course-spreadsheet/check.js';
import { importCourses } from '../course-spreadsheet/service.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';

const ACCESS = 'courses.manage';

/**
 * Making many courses from a CSV file, in two steps that take the same file: what it would make,
 * and making it. They are drafts: nothing is published and nobody is enrolled.
 */
export function registerCourseSpreadsheet(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: '/courses/spreadsheet/check',
    access: ACCESS,
    rawBody: IMPORT_MEDIA_TYPE,
    response: SpreadsheetCheckResponse,
    errors: ['payload_too_large'],
    handler: ({ principal, raw }) => checkCourses(db(), principal.organisationId, raw),
  });

  api.route({
    method: 'post',
    path: '/courses/spreadsheet',
    access: ACCESS,
    query: SpreadsheetQuery,
    rawBody: IMPORT_MEDIA_TYPE,
    response: SpreadsheetImportResponse,
    errors: ['payload_too_large', 'conflict', 'company_categories_limit'],
    handler: ({ principal, requestId, query, raw, log }) =>
      importCourses({ db: db(), log }, { ...query, actor: actorOf(principal, requestId) }, raw),
  });
}
