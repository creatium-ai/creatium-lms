import { type Database } from '@open-lms/db';
import { warnNearCompanyLimit } from '../company-sign-up/near-limit.js';
import { signUpSetup } from '../company-sign-up/service.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { inviteSetup, type InviteSetup } from '../invites/setup.js';
import { registerCompanySignUpRoutes } from '../routes/company-sign-up.js';
import { registerMeRoutes } from '../routes/me.js';
import { registerMyLmsRoutes } from '../routes/my-lms.js';
import { showsSupport } from '../routes/support.js';
import { type SampleCourses } from '../sample-courses/settings.js';
import { type SupportSettings } from '../support/settings.js';
import { showsMyLms } from './service.js';
import { makingSetup } from './setup.js';

interface ManyLmsOptions {
  invites?: Partial<InviteSetup>;
  /** What each new company starts with. */
  sampleCourses?: SampleCourses;
  /** Where admins' questions go. */
  support?: SupportSettings;
}

/** Companies that sign themselves up, and accounts that have or make several of them. */
export function registerManyLms(
  api: Api,
  db: () => Database,
  { invites, sampleCourses, support }: ManyLmsOptions,
  log: Log,
): void {
  const signUp = signUpSetup(inviteSetup(invites), log, sampleCourses);
  void warnNearCompanyLimit(db, log, signUp?.limits.maxCompanies);
  const making = makingSetup(signUp, log);
  registerMeRoutes(api, {
    myLms: (principal) => showsMyLms(principal, making),
    support: (principal) => showsSupport(principal, support),
  });
  const membersMayMake = making !== undefined && making.more.who !== 'off';
  registerCompanySignUpRoutes(api, db, signUp && { ...signUp, membersMayMake });
  registerMyLmsRoutes(api, db, making);
}
