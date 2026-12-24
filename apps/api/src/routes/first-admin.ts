import { FIRST_ADMIN_ERRORS, FirstAdminBody, FirstAdminResponse } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type FirstAdminPage } from '../first-admin-page.js';
import { type Api } from '../http/route.js';
import { giveToNewCompany } from '../sample-courses/give.js';
import { type SampleCourses } from '../sample-courses/settings.js';

const PATH = '/first-admin';

/**
 * There only on an install that turns the page on. Nobody can sign in yet, so nobody is asked to:
 * the page decides by itself whether it is still open.
 */
export function registerFirstAdminRoutes(
  api: Api,
  db: () => Database,
  page: FirstAdminPage,
  sampleCourses?: SampleCourses,
): void {
  api.route({
    method: 'get',
    path: PATH,
    access: 'public',
    response: FirstAdminResponse,
    cacheControl: 'no-store',
    errors: ['auth_unavailable'],
    handler: async () => ({ state: await page.state(db()) }),
  });

  api.route({
    method: 'post',
    path: PATH,
    access: 'public',
    body: FirstAdminBody,
    response: FirstAdminResponse,
    cacheControl: 'no-store',
    errors: FIRST_ADMIN_ERRORS,
    handler: async ({ body, log }) => {
      const organisationId = await page.create(db(), log, body);
      await giveToNewCompany(db(), organisationId, sampleCourses, log);
      return { state: 'done' as const };
    },
  });
}
