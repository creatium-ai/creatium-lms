import { MyTimeZone } from '@open-lms/contracts';
import { keepOwnTimeZone, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';

/**
 * The time zone of the caller's browser, which decides the day on their certificates. Whose it is
 * comes from the token. Only the copy of their data gives it back, and it goes into no log.
 */
export function registerMyTimeZoneRoute(api: Api, db: () => Database): void {
  api.route({
    method: 'put',
    path: '/me/time-zone',
    access: 'signed-in',
    body: MyTimeZone,
    response: MyTimeZone,
    handler: async ({ principal, body }) => {
      if (!(await keepOwnTimeZone(db(), principal, body.timeZone))) {
        throw new ApiError('validation_failed', 'Use a time zone this server knows.');
      }
      return body;
    },
  });
}
