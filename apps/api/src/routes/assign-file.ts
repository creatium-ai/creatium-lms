import { AssignFileCheckResponse, IMPORT_MEDIA_TYPE } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { checkAssignFile } from '../assign-file/check.js';
import { type Api } from '../http/route.js';

const ACCESS = 'enrolments.manage';

/** Assigning courses to people from a CSV file: what the file would do. It changes nothing. */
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
}
