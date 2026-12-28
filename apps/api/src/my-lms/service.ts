import {
  ADMIN_ROLES,
  type MyLmsList,
  type NewLmsBody,
  type NewLmsResponse,
} from '@open-lms/contracts';
import {
  createLms,
  lmsMadeBy,
  lmsOfAccount,
  nextCompanySlug,
  type AccountLms,
  type Database,
  type MadeLms,
} from '@open-lms/db';
import { type z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { adminMfaRequired } from '../auth/settings.js';
import { signInOf, type SignInMoment } from '../auth/signed-in-at.js';
import { nameFrom } from '../company-sign-up/name.js';
import { logCompanyMark } from '../company-sign-up/near-limit.js';
import { giveToNewCompany } from '../sample-courses/give.js';
import { companiesFull, taken } from '../company-sign-up/refusals.js';
import { type SignUp } from '../company-sign-up/service.js';
import { ApiError } from '../errors.js';
import { FIRST_ADMIN_ROLE } from '../first-admin.js';
import { type Log } from '../http/request-context.js';
import { pictureOf } from '../routes/picture.js';
import { accountsShareLms, type MoreLms } from './settings.js';

/** What making one needs. Undefined on an install where companies cannot sign themselves up. */
export interface Making {
  signUp: SignUp;
  more: MoreLms;
}

/** A sign-in that proves whose mailbox it is, and was not made by one company's own service. */
type Proven = SignInMoment & { email: string };

const isAdmin = (roles: readonly string[]): boolean =>
  ADMIN_ROLES.some((role) => roles.includes(role));

function provenBy(principal: Principal, making: Making | undefined): Proven | undefined {
  const moment = signInOf(principal);
  const email = moment?.email;
  const allowed = making !== undefined && making.more.who !== 'off';
  return allowed && email !== undefined && moment?.every
    ? { ...(moment as SignInMoment), email }
    : undefined;
}

// An admin role counts for nothing before its one-time code, so it does not open this either.
const adminCounts = ({ otp }: SignInMoment): boolean => otp || !adminMfaRequired(process.env);

/** For the menu, on every page: from what is known already, without asking the database. */
export function showsMyLms(principal: Principal, making: Making | undefined): boolean {
  if (!accountsShareLms(process.env) || !signInOf(principal)?.every) {
    return false;
  }
  if (principal.elsewhere) {
    return true;
  }
  const mayMake = making?.more.who === 'anyone' || isAdmin(principal.roles);
  return mayMake && provenBy(principal, making) !== undefined;
}

/** `not_offered` is every reason that is not about the person: they are not told which. */
type WhyNot = NonNullable<MyLmsList['whyNot']> | 'not_offered';

async function whyNotMake(
  db: Database,
  making: Making | undefined,
  principal: Principal,
  mine: () => Promise<readonly AccountLms[]>,
): Promise<WhyNot | undefined> {
  const proven = provenBy(principal, making);
  if (!making || !proven) {
    return 'not_offered';
  }
  const { who, maxPerAccount } = making.more;
  if ((await lmsMadeBy(db, proven.subject)) >= maxPerAccount) {
    return 'limit';
  }
  if (who === 'anyone') {
    return undefined;
  }
  if (!(await mine()).some(({ roles }) => isAdmin(roles))) {
    return 'not_admin';
  }
  return adminCounts(proven) ? undefined : 'not_offered';
}

/** The caller's own LMSs, by their sign-in account. The one they are in is always there. */
export async function listMyLms(
  db: Database,
  making: Making | undefined,
  principal: Principal,
): Promise<MyLmsList> {
  const { organisationId } = principal;
  const moment = signInOf(principal);
  const mine = moment === undefined ? [] : await lmsOfAccount(db, moment.subject);
  // One company's own sign-in service opens that company only, so the others are not named.
  const shown = moment?.every ? mine : mine.filter(({ id }) => id === organisationId);
  const whyNot = await whyNotMake(db, making, principal, () => Promise.resolve(mine));
  return {
    items: shown.map((lms) => ({ ...lms, open: lms.id === organisationId })),
    canCreate: whyNot === undefined,
    ...(whyNot === undefined || whyNot === 'not_offered' ? {} : { whyNot }),
    ...(accountsShareLms(process.env) ? {} : { oneEach: true as const }),
  };
}

const notAllowed = () => new ApiError('forbidden', 'You cannot make another LMS here.');

const tooManyMade = (most: number) =>
  new ApiError('conflict', `You can make up to ${most} LMSs here.`, [
    { path: 'companies', message: 'account_limit' },
  ]);

export interface Request {
  principal: Principal;
  requestId: string;
  body: z.output<typeof NewLmsBody>;
  log: Log;
}

/** Throws unless the caller may make one more. The limit is told apart, so they know whom to ask. */
async function checkMayMake(
  db: Database,
  making: Making | undefined,
  principal: Principal,
): Promise<Making> {
  const subject = provenBy(principal, making)?.subject;
  const whyNot = await whyNotMake(db, making, principal, async () =>
    subject === undefined ? [] : lmsOfAccount(db, subject),
  );
  if (making && whyNot === 'limit') {
    throw tooManyMade(making.more.maxPerAccount);
  }
  if (!making || whyNot !== undefined) {
    throw notAllowed();
  }
  return making;
}

/** Why the database made none. */
async function refusalOf(
  db: Database,
  result: Exclude<MadeLms, object>,
  { slug, most }: { slug: string; most: number },
): Promise<ApiError> {
  if (result === 'taken') {
    return taken(await nextCompanySlug(db, slug));
  }
  return result === 'full' ? companiesFull() : tooManyMade(most);
}

async function made(db: Database, making: Making, { body, ...me }: Request): Promise<MadeLms> {
  const { principal, requestId } = me;
  const { email, subject } = provenBy(principal, making) as Proven;
  const { name, slug, look, logo } = body;
  return createLms(db, {
    account: { subject, email, displayName: principal.displayName ?? nameFrom(email).displayName },
    name,
    slug,
    look,
    logo: logo && pictureOf(logo),
    role: FIRST_ADMIN_ROLE,
    requestId,
    maxPerAccount: making.more.maxPerAccount,
    maxCompanies: making.signUp.limits.maxCompanies,
  });
}

/** Makes an LMS the caller is the admin of. Their sign-in proved the email, so no code is sent. */
export async function makeLms(
  db: Database,
  given: Making | undefined,
  request: Request,
): Promise<NewLmsResponse> {
  const { principal, body, log } = request;
  const making = await checkMayMake(db, given, principal);
  const result = await made(db, making, request);
  if (typeof result === 'string') {
    throw await refusalOf(db, result, { slug: body.slug, most: making.more.maxPerAccount });
  }
  const { organisationId } = result.actor;
  log({ level: 'info', msg: 'LMS made by an account', organisationId });
  logCompanyMark(log, result.companies, making.signUp.limits.maxCompanies);
  await giveToNewCompany(db, organisationId, making.signUp.sampleCourses, log);
  return { id: organisationId };
}
