import { randomUUID } from 'node:crypto';
import {
  type GoogleCompanyBody,
  type GoogleCompanyResponse,
  type GoogleSignInResponse,
} from '@open-lms/contracts';
import {
  accountIsSomebody,
  companyEmailKnown,
  companySignsIn,
  nextCompanySlug,
  saveCompanySignUp,
} from '@open-lms/db';
import { codeHash, newProof } from '../company-sign-up/code.js';
import { firstLms } from '../company-sign-up/first-lms.js';
import { MINUTE_MS } from '../company-sign-up/limits.js';
import { companiesFull, taken } from '../company-sign-up/refusals.js';
import { confirm, type SignUp } from '../company-sign-up/service.js';
import { ApiError } from '../errors.js';
import { type Standing } from '../invites/accounts.js';
import { type Log } from '../http/request-context.js';
import { linkedAccount, openAccount, REFUSED, type GoogleDeps, type Ready } from './account.js';
import { type GooglePerson } from './provider.js';
import { type Ticket } from './ticket.js';

export interface SignUpDeps extends GoogleDeps {
  signUp: SignUp;
  log: Log;
}

/** `make`: a company comes next, for someone new or for an account that is in none. */
type Next = { answer: GoogleSignInResponse } | { make: Ready | 'account' };

async function nextFor(deps: SignUpDeps, google: GooglePerson, account: Ready): Promise<Next> {
  const { db } = deps;
  const { signInId: subject, email } = account;
  const inOne = (await accountIsSomebody(db, subject)) || (await companyEmailKnown(db, email));
  // Without a pass a mailbox is not enough for this account, so nothing is made for it either.
  return inOne || !account.signInPass || (await companySignsIn(db, { subject, email }))
    ? { answer: await openAccount(deps, google, account) }
    : { make: account };
}

async function nextWithoutLink(deps: SignUpDeps, google: GooglePerson): Promise<Next> {
  const { db, proven, signUp } = deps;
  const { email } = google;
  if (!google.runsMailbox) {
    return { answer: { kind: 'use_email' } };
  }
  const account = await proven.byEmail(email);
  if (account.state === 'ready') {
    return nextFor(deps, google, account);
  }
  if (account.state === 'unproven' || account.state === 'waiting') {
    return { answer: { kind: 'code', email } };
  }
  // A sign-up that was cut off can leave an account that nobody can use. That one is new still.
  const used = (await companyEmailKnown(db, email)) || (await signUp.accounts.canSignIn(email));
  return used ? { answer: REFUSED } : { make: 'account' };
}

/** For the button on the sign-up page. Someone with an LMS is simply signed in. */
export async function nextOnSignUp(deps: SignUpDeps, google: GooglePerson): Promise<Next> {
  const linked = await linkedAccount(deps, google);
  if (linked === 'closed') {
    return { answer: REFUSED };
  }
  return linked ? nextFor(deps, google, linked) : nextWithoutLink(deps, google);
}

const startAgain = (): ApiError =>
  new ApiError('validation_failed', 'Start again with Google.', [
    { path: 'body.ticket', message: 'It was used, it is too old, or the account has changed.' },
  ]);

type Company = Pick<GoogleCompanyBody, 'name' | 'slug'>;

/** Goes through the same steps as a sign-up by code, with a code nobody ever sees. */
async function makeForNew({ db, signUp, log }: SignUpDeps, email: string, company: Company) {
  const id = randomUUID();
  const proof = newProof();
  await saveCompanySignUp(db, {
    ...company,
    id,
    email,
    codeHash: await codeHash(id, proof),
    lifetimeMs: signUp.limits.minutes * MINUTE_MS,
  });
  await confirm(db, signUp, { id, proof }, log).catch((err: unknown) => {
    // Nobody typed a code. The same press, sent twice, made the company a moment ago.
    const isUsed = err instanceof ApiError && err.details?.some(({ path }) => path === 'body.code');
    throw isUsed ? startAgain() : err;
  });
}

async function makeForAccount({ db, signUp, log }: SignUpDeps, account: Ready, company: Company) {
  const { signInId, email } = account;
  const made = await firstLms(db, signUp, { signInId, person: { email, ...company }, log });
  if (made === 'taken') {
    throw taken(await nextCompanySlug(db, company.slug));
  }
  if (made === 'full') {
    throw companiesFull();
  }
  if (made !== 'made') {
    throw startAgain();
  }
}

/** What a ticket for this company says about its account. */
export const accountOf = (make: Ready | 'account'): string | undefined =>
  make === 'account' ? undefined : make.signInId;

/** The account the company was made for, as it stands afterwards. */
async function makeFor(
  deps: SignUpDeps,
  { email }: GooglePerson,
  make: Ready | 'account',
  company: Company,
): Promise<Standing> {
  if (make === 'account') {
    await makeForNew(deps, email, company);
    return deps.proven.byEmail(email);
  }
  await makeForAccount(deps, make, company);
  const now = await deps.proven.byId(make.signInId);
  return now.state === 'ready' && now.email !== make.email ? { state: 'closed' } : now;
}

/**
 * Makes the company, with the person as its admin, and signs them in. A ticket works once: whoever
 * has a company already gets nothing for it. One that made nothing, since the company's address was
 * taken, works again with another address.
 */
export async function makeCompany(
  deps: SignUpDeps,
  ticket: Ticket | undefined,
  company: Company,
): Promise<GoogleCompanyResponse> {
  if (!ticket) {
    throw startAgain();
  }
  const google = ticket.person;
  // Asked again: much can have happened while the person thought of a name.
  const next = await nextOnSignUp(deps, google);
  if ('answer' in next || accountOf(next.make) !== ticket.account) {
    throw startAgain();
  }
  const account = await makeFor(deps, google, next.make, company);
  const answer = account.state === 'ready' && (await openAccount(deps, google, account));
  if (!answer || answer.kind !== 'sign_in') {
    throw startAgain();
  }
  return answer;
}
