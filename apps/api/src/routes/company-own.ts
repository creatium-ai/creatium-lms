import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { registerBadgeRoutes } from './badges.js';
import { registerCommunityRoutes } from './community.js';
import { registerCompanyPolicyRoutes } from './company-policies.js';
import { registerLanguageRoutes } from './languages.js';
import { registerMessageRoutes } from './messages.js';
import { registerCompanyCalendarRoutes } from './my-calendar.js';
import { registerMyCompanyPolicyRoutes } from './my-company-policies.js';
import { registerSavedReportRoutes } from './saved-reports.js';

/** What a company keeps beside its courses. */
export function registerCompanyOwnRoutes(api: Api, db: () => Database): void {
  registerCompanyPolicyRoutes(api, db);
  registerMyCompanyPolicyRoutes(api, db);
  registerSavedReportRoutes(api, db);
  registerCompanyCalendarRoutes(api, db);
  registerBadgeRoutes(api, db);
  registerMessageRoutes(api, db);
  registerCommunityRoutes(api, db);
  registerLanguageRoutes(api, db);
}
