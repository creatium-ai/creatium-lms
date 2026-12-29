import { type GoogleSignInResponse } from '@open-lms/contracts';
import {
  companyEmailKnown,
  companySignsIn,
  findGoogleLink,
  forgetGoogle,
  linkGoogle,
  type Database,
} from '@open-lms/db';
import { type ProvenAccounts, type Standing } from '../invites/accounts.js';
import { type GooglePerson } from './provider.js';

export interface GoogleDeps {
  db: Database;
  proven: ProvenAccounts;
}

export type Ready = Extract<Standing, { state: 'ready' }>;

export const REFUSED = { kind: 'refused' } as const;

/**
 * The account this Google account was tied to before, whatever address Google has now. Undefined
 * without one, and when the account is gone, or has another address or a newer password since: then
 * Google's address has to prove itself again.
 */
export async function linkedAccount(
  { db, proven }: GoogleDeps,
  { id }: GooglePerson,
): Promise<Ready | 'closed' | undefined> {
  const link = await findGoogleLink(db, id);
  if (!link) {
    return undefined;
  }
  const account = await proven.byId(link.subject);
  if (account.state === 'closed') {
    return 'closed';
  }
  const isCurrent =
    account.state === 'ready' &&
    link.madeFor(account.email) &&
    link.since.getTime() >= (account.passwordSince ?? 0);
  if (isCurrent) {
    return account;
  }
  await forgetGoogle(db, id);
  return undefined;
}

/**
 * Signs in to an account as a right emailed code does. The sign-in server still asks for the
 * second step. Never where a company's own sign-in has a say. An account that another Google
 * account opens already is left to an emailed code: the address may have changed hands.
 */
export async function openAccount(
  { db }: GoogleDeps,
  google: GooglePerson,
  { signInId: subject, email, signInPass, passwordSince }: Ready,
  /** The person an invite was made for, when they came in by its link. */
  invited?: string,
): Promise<GoogleSignInResponse> {
  if (await companySignsIn(db, { subject, email, byInvite: invited !== undefined })) {
    return REFUSED;
  }
  const link = { googleId: google.id, subject, email, personId: invited, passwordSince };
  if (!signInPass || !(await linkGoogle(db, link))) {
    return { kind: 'code', email };
  }
  return { kind: 'sign_in', email, signInPass };
}

/** For the button on a sign-in page. It never makes an account or a person. */
export async function signInWithGoogle(
  deps: GoogleDeps,
  google: GooglePerson,
): Promise<GoogleSignInResponse> {
  const linked = await linkedAccount(deps, google);
  if (linked) {
    return linked === 'closed' ? REFUSED : openAccount(deps, google, linked);
  }
  const { email } = google;
  if (!google.runsMailbox) {
    // Said before looking, so it tells nothing about an address that may be somebody else's.
    return { kind: 'code', email };
  }
  const account = await deps.proven.byEmail(email);
  if (account.state === 'ready') {
    return openAccount(deps, google, account);
  }
  // The first way into an account made for an invite is the invite, or an emailed code.
  if (account.state === 'unproven' || account.state === 'waiting') {
    return { kind: 'code', email };
  }
  const known = account.state === 'closed' || (await companyEmailKnown(deps.db, email));
  return known ? REFUSED : { kind: 'no_account' };
}
