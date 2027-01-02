import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { type InviteSetup } from '../invites/setup.js';
import { registerCalendarRoute } from './calendar.js';
import { registerMyCalendarLinkRoutes } from './my-calendar-link.js';
import { registerMyDesktopLinkRoutes } from './my-desktop-link.js';
import { registerMyNameRoutes } from './my-name.js';
import { registerMyNoticeChoiceRoutes } from './my-notice-choices.js';
import { registerMySignInRoutes } from './my-sign-in.js';

/** What people change about their own account: name, sign-in, calendar link and notices. */
export function registerMyAccountRoutes(api: Api, db: () => Database, invites: InviteSetup): void {
  registerMyNameRoutes(api, db);
  registerMySignInRoutes(api, db, invites);
  registerMyCalendarLinkRoutes(api, db, invites.webOrigin);
  registerMyNoticeChoiceRoutes(api, db);
  registerMyDesktopLinkRoutes(api, db, invites);
  registerCalendarRoute(api, db, invites.webOrigin);
}
