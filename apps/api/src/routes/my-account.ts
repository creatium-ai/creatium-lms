import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { type InviteSetup } from '../invites/setup.js';
import { registerMyNameRoutes } from './my-name.js';
import { registerMySignInRoutes } from './my-sign-in.js';

/** What people change about their own account: their name, and how they sign in. */
export function registerMyAccountRoutes(api: Api, db: () => Database, invites: InviteSetup): void {
  registerMyNameRoutes(api, db);
  registerMySignInRoutes(api, db, invites);
}
