import {
  organisationOfService,
  rememberVouched,
  trustedServices,
  type Database,
  type FirstSignIn,
  type Vouched,
  type WhichOrganisation,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { accountsShareLms } from '../my-lms/settings.js';
import { cannotTell, type TiedTo } from './tied-to.js';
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

const vouched = (alias: string, reach: Reach | undefined): Vouched => ({
  alias,
  organisationId: typeof reach === 'object' ? reach.in : null,
});

/** The services tied to the account now, without those trusted for all, and any time before. */
async function everTied(db: Database, subject: string, services: string[]): Promise<Vouched[]> {
  const now: Vouched[] = [];
  for (const alias of services) {
    const reach = await reachOfService(db, alias);
    if (reach !== 'every') {
      now.push(vouched(alias, reach));
    }
  }
  const kept = await rememberVouched(db, subject, now);
  // Kept before the service got its company, or after it was taken off. The company is known.
  const known = new Set(kept.flatMap((one) => (one.organisationId ? one.alias : [])));
  return [...now, ...kept.filter((one) => one.organisationId || !known.has(one.alias))];
}

/** The company of a service that had none when it was kept may be known by now. */
const reachOfVouched = (db: Database, { alias, organisationId }: Vouched) =>
  organisationId ? Promise.resolve({ in: organisationId }) : reachOfService(db, alias);

/**
 * For a sign-in that no company vouched for. It still opens one company alone when that company
 * could have set the account up for it, with a password or an account of theirs somewhere else.
 * An account that was kept opens nothing while nobody can tell who signs it in now. When what was
 * kept cannot be read or written this throws, so the sign-in opens nothing either.
 */
async function reachOfAccount(db: Database, claims: TokenClaims, tiedTo: TiedTo): Promise<Reach> {
  const services = await tiedTo(claims);
  const companies = new Set<string>();
  for (const one of await everTied(db, claims.subject, services ?? [])) {
    const reach = await reachOfVouched(db, one);
    if (reach === undefined) {
      throw noCompany(one.alias);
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
  if (company === undefined) {
    return services ? 'every' : 'only';
  }
  if (!services) {
    // Another company may be the one that signed it in now.
    throw refused(
      'We could not check who signs you in here. Sign in again, or ask whoever runs this LMS.',
      `nobody can tell who signed in subject ${claims.subject}, which is kept for a company`,
    );
  }
  return { in: company };
}

/** For a sign-in through an outside service. Undefined when that one is trusted for all. */
async function reachThrough(
  db: Database,
  subject: string,
  provider: string,
): Promise<Reach | undefined> {
  const reach = await reachOfService(db, provider);
  if (reach === 'every') {
    return undefined;
  }
  // Also while accounts are not shared: it has to be known on the day they are.
  await rememberVouched(db, subject, [vouched(provider, reach)]);
  if (reach === undefined && accountsShareLms(process.env)) {
    throw noCompany(provider);
  }
  return reach ?? 'only';
}

export async function reachOf(db: Database, claims: TokenClaims, tiedTo: TiedTo): Promise<Reach> {
  const { provider, serviceReported } = claims;
  const through =
    provider === undefined ? undefined : await reachThrough(db, claims.subject, provider);
  if (through) {
    return through;
  }
  const reported = provider !== undefined || serviceReported;
  if (!accountsShareLms(process.env)) {
    return reported ? 'every' : 'only';
  }
  return reachOfAccount(db, claims, reported ? tiedTo : cannotTell);
}

/** An assistant has no page to say which LMS is open: it is for the first one, for good. */
export const forAssistant = (reach: Reach): WhichOrganisation =>
  reach === 'every' ? 'first' : reach;

/** Whom a first sign-in may be tied to. */
export const tiesOf = (reach: Reach): Pick<FirstSignIn, 'within' | 'another'> =>
  typeof reach === 'object' ? { within: reach.in, another: accountsShareLms(process.env) } : {};
