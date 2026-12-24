import { MyLmsList, NewLmsBody, NewLmsResponse } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { listMyLms, makeLms, type Making } from '../my-lms/service.js';

const PATH = '/me/lms';

/** The LMSs of the caller's sign-in account, and one more. */
export function registerMyLmsRoutes(
  api: Api,
  db: () => Database,
  making: Making | undefined,
): void {
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    response: MyLmsList,
    handler: ({ principal }) => listMyLms(db(), making, principal),
  });

  // Not a permission: a role is about one LMS, and this makes another. The service decides.
  api.route({
    method: 'post',
    path: PATH,
    access: 'signed-in',
    body: NewLmsBody,
    response: NewLmsResponse,
    status: 201,
    errors: ['forbidden', 'conflict', 'company_storage_limit'],
    handler: ({ principal, requestId, body, log }) =>
      makeLms(db(), making, { principal, requestId, body, log }),
  });
}
