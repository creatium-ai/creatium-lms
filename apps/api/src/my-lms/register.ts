import { type Database } from '@open-lms/db';
import { warnNearCompanyLimit } from '../company-sign-up/near-limit.js';
import { signUpSetup, type SignUp } from '../company-sign-up/service.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { inviteSetup, type InviteSetup } from '../invites/setup.js';
import { registerCompanySignUpRoutes } from '../routes/company-sign-up.js';
import { registerMeRoutes } from '../routes/me.js';
import { registerMyLmsRoutes } from '../routes/my-lms.js';
import { type SampleCourses } from '../sample-courses/settings.js';
import { showsMyLms } from './service.js';
import { makingSetup } from './setup.js';

interface ManyLmsOptions {
  db?: Database;
  invites?: Partial<InviteSetup>;
  /** What each new company starts with. */
  sampleCourses?: SampleCourses;
}

/**
 * Companies that sign themselves up, and accounts that have or make several of them. Answers how a
 * sign-up goes, where there is one.
 */
export function registerManyLms(
  api: Api,
  db: () => Database,
  { invites, sampleCourses, db: configured }: ManyLmsOptions,
  log: Log,
): SignUp | undefined {
  const signUp = signUpSetup(inviteSetup(invites), log, sampleCourses);
  void warnNearCompanyLimit(db, log, signUp?.limits.maxCompanies);
  const making = makingSetup(signUp, log);
  registerMeRoutes(api, configured ? db : undefined, (principal) => showsMyLms(principal, making));
  const membersMayMake = making !== undefined && making.more.who !== 'off';
  registerCompanySignUpRoutes(api, db, signUp && { ...signUp, membersMayMake });
  registerMyLmsRoutes(api, db, making);
  return signUp;
}
