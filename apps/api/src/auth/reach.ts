import {
  organisationOfService,
  trustedServices,
  type Database,
  type FirstSignIn,
  type WhichOrganisation,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { accountsShareLms } from '../my-lms/settings.js';
import { type TokenClaims } from './token.js';

/**
 * How far one sign-in goes among the account's LMSs. `every`: the person came in by themselves, or
 * through a service trusted for all. `in`: a company's or school's own service, whose operator can
 * sign in as any of its people, so it opens that one. `only`: who vouched for it is not certain, so
 * it works for an account that has a single LMS.
 */
export type Reach = 'every' | 'only' | { in: string };

const noCompany = (alias: string): ApiError =>
  new ApiError(
    'not_registered',
    'This sign-in service does not open an LMS here yet. Ask whoever runs this LMS.',
    undefined,
    { cause: new Error(`the sign-in service ${alias} has no company, see db:companies sign-in`) },
  );

export async function reachOf(db: Database, claims: TokenClaims): Promise<Reach> {
  const { provider, serviceReported } = claims;
  if (provider === undefined) {
    return serviceReported ? 'every' : 'only';
  }
  const organisationId = await organisationOfService(db, provider);
  if (organisationId) {
    return { in: organisationId };
  }
  if (trustedServices(process.env).includes(provider)) {
    return 'every';
  }
  if (accountsShareLms(process.env)) {
    throw noCompany(provider);
  }
  return 'only';
}

/** An assistant has no page to say which LMS is open: it is for the first one, for good. */
export const forAssistant = (reach: Reach): WhichOrganisation =>
  reach === 'every' ? 'first' : reach;

/** Whom a first sign-in may be tied to. */
export const tiesOf = (reach: Reach): Pick<FirstSignIn, 'within' | 'another'> =>
  typeof reach === 'object' ? { within: reach.in, another: accountsShareLms(process.env) } : {};
