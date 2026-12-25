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
import { type Log } from '../http/request-context.js';
import { linkedAccount, openAccount, REFUSED, type GoogleDeps, type Ready } from './account.js';
import { type GooglePerson } from './provider.js';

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
  await confirm(db, signUp, { id, proof }, log);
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
}

const startAgain = (): ApiError =>
  new ApiError('validation_failed', 'Start again with Google.', [
    { path: 'body.ticket', message: 'This took too long, or the account has changed.' },
  ]);

/** Makes the company, with the person as its admin, and signs them in. */
export async function makeCompany(
  deps: SignUpDeps,
  google: GooglePerson | undefined,
  { name, slug }: Company,
): Promise<GoogleCompanyResponse> {
  if (!google) {
    throw startAgain();
  }
  // Asked again: much can have happened while the person thought of a name.
  const next = await nextOnSignUp(deps, google);
  if ('make' in next) {
    const { make } = next;
    await (make === 'account'
      ? makeForNew(deps, google.email, { name, slug })
      : makeForAccount(deps, make, { name, slug }));
  }
  const account =
    'make' in next && next.make !== 'account'
      ? await deps.proven.byId(next.make.signInId)
      : await deps.proven.byEmail(google.email);
  const answer =
    'answer' in next
      ? next.answer
      : account.state === 'ready' && (await openAccount(deps, google, account));
  if (!answer || answer.kind !== 'sign_in') {
    throw startAgain();
  }
  return answer;
}
