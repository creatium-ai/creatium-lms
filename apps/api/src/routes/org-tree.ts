import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { registerJobTargets } from './job-targets.js';
import { registerJobRoleRoutes } from './job-roles.js';
import { registerOrgUnitMemberRoutes } from './org-unit-members.js';
import { registerUnitRoleRoutes } from './org-unit-roles.js';
import { registerOrgUnitRoutes } from './org-units.js';
import { registerSkillRoutes } from './skills.js';

/** Company skills, units, their members and the roles held over them. */
export function registerOrgTreeRoutes(api: Api, db: () => Database): void {
  registerOrgUnitRoutes(api, db);
  registerJobRoleRoutes(api, db);
  registerJobTargets(api, db);
  registerOrgUnitMemberRoutes(api, db);
  registerUnitRoleRoutes(api, db);
  registerSkillRoutes(api, db);
}
