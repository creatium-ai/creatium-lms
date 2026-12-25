import {
  IMPORT_MEDIA_TYPE,
  ImportCheckQuery,
  ImportCheckResponse,
  ImportQuery,
  ImportResponse,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { checkImport } from '../people/import/check.js';
import { importFile } from '../people/import/service.js';
import { type CodeSetup } from '../people/sign-in-code.js';

const MANAGE_PEOPLE = 'people.manage';

/**
 * Adding and changing people from a CSV file, in two steps that take the same file: what it would
 * do, and doing it. No mail goes out and no sign-in account is made.
 */
export function registerPeopleImportRoutes(api: Api, db: () => Database, setup: CodeSetup): void {
  api.route({
    method: 'post',
    path: '/people/import/check',
    access: MANAGE_PEOPLE,
    query: ImportCheckQuery,
    rawBody: IMPORT_MEDIA_TYPE,
    response: ImportCheckResponse,
    errors: ['payload_too_large'],
    handler: ({ principal, query, raw }) => checkImport(db(), principal, query, raw),
  });

  api.route({
    method: 'post',
    path: '/people/import',
    access: MANAGE_PEOPLE,
    query: ImportQuery,
    rawBody: IMPORT_MEDIA_TYPE,
    response: ImportResponse,
    errors: ['payload_too_large', 'conflict', 'company_people_limit'],
    handler: ({ principal, requestId, query, raw, log }) => {
      const asked = { principal, actor: actorOf(principal, requestId), ...query };
      return importFile({ db: db(), setup, log }, asked, raw);
    },
  });
}
