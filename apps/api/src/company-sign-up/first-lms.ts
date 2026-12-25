import { accountIsSomebody, createLms, rememberVouched, type Database } from '@open-lms/db';
import { FIRST_ADMIN_ROLE } from '../first-admin.js';
import { type Log } from '../http/request-context.js';
import { giveToNewCompany } from '../sample-courses/give.js';
import { nameFrom } from './name.js';
import { logCompanyMark } from './near-limit.js';
import { type SignUp } from './service.js';

interface Asked {
  signInId: string;
  person: { email: string; name: string; slug: string };
  log: Log;
}

/**
 * For an account that is in no LMS: makes the company they typed, with them as its admin, as for
 * someone new. The account itself is left as it is. Call it only after a right code that nobody
 * guessed, for an email that nobody here has. `has_one`: nothing was made, and they just sign in.
 */
export async function firstLms(
  db: Database,
  { limits, sampleCourses }: Pick<SignUp, 'limits' | 'sampleCourses'>,
  { signInId, person: { email, name, slug }, log }: Asked,
): Promise<'made' | 'has_one' | 'kept' | 'taken' | 'full'> {
  // Their email can have changed on the sign-in server since they joined.
  if (await accountIsSomebody(db, signInId)) {
    return 'has_one';
  }
  // A past link still counts, even if the service had no company.
  if ((await rememberVouched(db, signInId, [])).length > 0) {
    return 'kept';
  }
  const made = await createLms(db, {
    account: { subject: signInId, email, displayName: nameFrom(email).displayName },
    name,
    slug,
    role: FIRST_ADMIN_ROLE,
    requestId: null,
    setupToDo: true,
    maxPerAccount: 1,
    maxCompanies: limits.maxCompanies,
  });
  if (typeof made === 'string') {
    return made === 'too_many' ? 'has_one' : made;
  }
  const { organisationId } = made.actor;
  log({ level: 'info', msg: 'company sign-up: LMS made for an account in none', organisationId });
  logCompanyMark(log, made.companies, limits.maxCompanies);
  await giveToNewCompany(db, organisationId, sampleCourses, log);
  return 'made';
}
