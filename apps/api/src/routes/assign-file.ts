import {
  AssignFileCheckResponse,
  AssignFileQuery,
  AssignFileResponse,
  IMPORT_MEDIA_TYPE,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { checkAssignFile } from '../assign-file/check.js';
import { saveAssignFile } from '../assign-file/save.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';

const ACCESS = 'enrolments.manage';

/**
 * Assigning courses to people from a CSV file, in two steps that take the same file: what it would
 * do, and doing it. What people have already stays as it is.
 */
export function registerAssignFile(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: '/enrolments/spreadsheet/check',
    access: ACCESS,
    rawBody: IMPORT_MEDIA_TYPE,
    response: AssignFileCheckResponse,
    errors: ['payload_too_large'],
    handler: ({ principal, raw }) => checkAssignFile(db(), principal.organisationId, raw),
  });

  api.route({
    method: 'post',
    path: '/enrolments/spreadsheet',
    access: ACCESS,
    query: AssignFileQuery,
    rawBody: IMPORT_MEDIA_TYPE,
    response: AssignFileResponse,
    errors: ['payload_too_large', 'conflict'],
    handler: ({ principal, requestId, query, raw, log }) =>
      saveAssignFile({ db: db(), log }, { ...query, actor: actorOf(principal, requestId) }, raw),
  });
}
