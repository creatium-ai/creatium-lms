import { type Database } from '@open-lms/db';
import { signUpSetup } from '../company-sign-up/service.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { inviteSetup, type InviteSetup } from '../invites/setup.js';
import { registerCompanySignUpRoutes } from '../routes/company-sign-up.js';
import { registerMeRoutes } from '../routes/me.js';
import { registerMyLmsRoutes } from '../routes/my-lms.js';
import { showsMyLms, type OnLmsMade } from './service.js';
import { makingSetup } from './setup.js';

interface ManyLmsOptions {
  invites?: Partial<InviteSetup>;
  onLmsMade?: OnLmsMade;
}

/** Companies that sign themselves up, and accounts that have or make several of them. */
export function registerManyLms(
  api: Api,
  db: () => Database,
  { invites, onLmsMade }: ManyLmsOptions,
  log: Log,
): void {
  const signUp = signUpSetup(inviteSetup(invites), log);
  const making = makingSetup(signUp, onLmsMade, log);
  registerMeRoutes(api, (principal) => showsMyLms(principal, making));
  registerCompanySignUpRoutes(api, db, signUp);
  registerMyLmsRoutes(api, db, making);
}
