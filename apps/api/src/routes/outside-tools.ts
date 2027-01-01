import { type Database } from '@open-lms/db';
import { type AppOptions } from '../app-options.js';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { registerAddonRoutes } from './addons.js';
import { registerLibraryRoutes } from './library.js';
import { registerLtiSharedCourseRoutes } from './lti-shared-courses.js';
import { registerLtiToolRoutes } from './lti-tools.js';
import { registerQuestionRoutes } from './questions.js';
import { registerWebhookRoutes } from './webhooks.js';

/** What courses are put together from: the library and the question bank. */
export function registerMaterialRoutes(api: Api, db: () => Database, lti: () => LtiContext): void {
  registerLibraryRoutes(api, db, lti);
  registerQuestionRoutes(api, db);
}

interface Given {
  db: () => Database;
  lti: () => LtiContext;
  webhooks?: AppOptions['webhooks'];
  webOrigin: string | undefined;
}

/**
 * The other systems an admin lets in: outside tools, another LMS that opens a course here, add-ons,
 * and the addresses that are told.
 */
export function registerToolRoutes(api: Api, { db, lti, webhooks = {}, webOrigin }: Given): void {
  registerLtiToolRoutes(api, db, lti);
  registerLtiSharedCourseRoutes(api, db, lti, webOrigin);
  registerAddonRoutes(api, { db, lti, webhooks });
  registerWebhookRoutes(api, db, webhooks);
}
