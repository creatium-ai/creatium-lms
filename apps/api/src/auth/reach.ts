import {
  organisationOfService,
  trustedServices,
  type Database,
  type FirstSignIn,
  type WhichOrganisation,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { accountsShareLms } from '../my-lms/settings.js';
import { type TiedTo } from './tied-to.js';
import { type TokenClaims } from './token.js';

/**
 * How far one sign-in goes among the account's LMSs. `every`: nobody but the person, or a service
 * trusted for all, can sign the account in. `in`: a company's or school's own service or directory
 * can, and whoever runs it could be any of its people, so it opens that one. `only`: who can is not
 * certain, so it works for an account that has a single LMS.
 */
export type Reach = 'every' | 'only' | { in: string };

const refused = (message: string, why: string): ApiError =>
  new ApiError('not_registered', message, undefined, { cause: new Error(why) });

const noCompany = (alias: string): ApiError =>
  refused(
    'This sign-in service does not open an LMS here yet. Ask whoever runs this LMS.',
    `the sign-in service ${alias} has no company, see db:companies sign-in`,
  );

/** The company one service opens, or that it is trusted for all. A company's own always wins. */
async function reachOfService(db: Database, alias: string): Promise<Reach | undefined> {
  const organisationId = await organisationOfService(db, alias);
  if (organisationId) {
    return { in: organisationId };
  }
  return trustedServices(process.env).includes(alias) ? 'every' : undefined;
}

/**
 * For a sign-in that no company vouched for. It still opens one company alone when that company
 * could have set the account up for it, with a password or an account of theirs somewhere else.
 */
async function reachOfAccount(db: Database, claims: TokenClaims, tiedTo: TiedTo): Promise<Reach> {
  const services = await tiedTo(claims);
  if (!services) {
    return 'only';
  }
  const companies = new Set<string>();
  for (const alias of services) {
    const reach = await reachOfService(db, alias);
    if (reach === undefined) {
      throw noCompany(alias);
    }
    if (typeof reach === 'object') {
      companies.add(reach.in);
    }
  }
  if (companies.size > 1) {
    throw refused(
      'More than one company signs you in here. Use the sign-in page of the one you want to open.',
      `subject ${claims.subject} is tied to the sign-in services of several companies`,
    );
  }
  const [company] = companies;
  return company === undefined ? 'every' : { in: company };
}

export async function reachOf(db: Database, claims: TokenClaims, tiedTo: TiedTo): Promise<Reach> {
  const { provider, serviceReported } = claims;
  const shared = accountsShareLms(process.env);
  if (provider !== undefined) {
    const reach = await reachOfService(db, provider);
    if (reach === undefined && shared) {
      throw noCompany(provider);
    }
    if (reach !== 'every') {
      return reach ?? 'only';
    }
  } else if (!serviceReported) {
    return 'only';
  }
  return shared ? reachOfAccount(db, claims, tiedTo) : 'every';
}

/** An assistant has no page to say which LMS is open: it is for the first one, for good. */
export const forAssistant = (reach: Reach): WhichOrganisation =>
  reach === 'every' ? 'first' : reach;

/** Whom a first sign-in may be tied to. */
export const tiesOf = (reach: Reach): Pick<FirstSignIn, 'within' | 'another'> =>
  typeof reach === 'object' ? { within: reach.in, another: accountsShareLms(process.env) } : {};
