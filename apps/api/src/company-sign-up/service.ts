import { randomUUID } from 'node:crypto';
import { type CompanySignUpBody, type ConfirmCompanySignUpBody } from '@open-lms/contracts';
import {
  closedCompanyEmail,
  companyEmailKnown,
  confirmCompanySignUp,
  nextCompanySlug,
  saveCompanySignUp,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { FIRST_ADMIN_ROLE } from '../first-admin.js';
import { type Log } from '../http/request-context.js';
import { type IssueSignInPass, type SignInAccounts } from '../invites/accounts.js';
import { passwordRefused } from '../invites/refusals.js';
import { type InviteSetup } from '../invites/setup.js';
import { companySignUpMessage } from '../mail/company-sign-up.js';
import { type Mailer } from '../mail/mailer.js';
import { invalidCode, provisionAdmin, type AdminAccounts } from './accounts.js';
import { codeHash, matchesCode, newCode } from './code.js';
import { nameFrom } from './name.js';
import { MINUTE_MS, signUpLimits, type SignUpLimits } from './limits.js';

export interface SignUp {
  webOrigin: string;
  accounts: AdminAccounts;
  mailer: Mailer;
  limits: SignUpLimits;
}

function adminAccounts(accounts: SignInAccounts): accounts is AdminAccounts {
  return !!accounts.firstPassword && !!accounts.canSignIn;
}

export function signUpSetup(setup: InviteSetup, log: Log): SignUp | undefined {
  if (process.env.COMPANY_SIGN_UP !== 'true') {
    return undefined;
  }
  const { webOrigin, accounts, mailer } = setup;
  const addresses = process.env.COMPANY_ADDRESSES === 'true';
  if (!addresses || !adminAccounts(accounts) || !mailer.configured || !webOrigin) {
    log({
      level: 'warn',
      msg: 'COMPANY_SIGN_UP is off. Set up COMPANY_ADDRESSES, sign-in accounts, mail and LMS_WEB_URL.',
    });
    return undefined;
  }
  try {
    const limits = signUpLimits(process.env);
    return { webOrigin, accounts, mailer, limits };
  } catch (error) {
    log({ level: 'warn', msg: `COMPANY_SIGN_UP is off. ${(error as Error).message}` });
    return undefined;
  }
}

const taken = (slug: string) =>
  new ApiError('conflict', 'That company address is taken.', [
    { path: 'body.slug', message: slug },
  ]);

// Account lookups and SMTP can take very different lengths of time. Neither is on the path
// to the public response. A known person receives only the sign-in link.
async function deliver(db: Database, setup: SignUp, body: CompanySignUpBody, code: string) {
  const { accounts, mailer, webOrigin, limits } = setup;
  const known = (await companyEmailKnown(db, body.email)) || (await accounts.canSignIn(body.email));
  const message = companySignUpMessage({
    ...body,
    code: known ? undefined : code,
    minutes: limits.minutes,
    webOrigin,
  });
  if (await closedCompanyEmail(db, body.email)) {
    return;
  }
  const answer = await mailer.send(message);
  if (answer.outcome !== 'sent') {
    throw new Error('Mail not sent');
  }
}

interface Sender {
  clientAddress: string;
  log: Log;
  body: CompanySignUpBody;
}

export async function sendCode(db: Database, setup: SignUp, { body, clientAddress, log }: Sender) {
  const { limits } = setup;
  limits.lookup(clientAddress);
  const free = await nextCompanySlug(db, body.slug);
  if (free !== body.slug) {
    throw taken(free);
  }
  limits.mail(clientAddress, body.email, log);
  const id = randomUUID();
  const code = newCode();
  await saveCompanySignUp(db, {
    ...body,
    id,
    codeHash: await codeHash(id, code),
    lifetimeMs: limits.minutes * MINUTE_MS,
  });
  void deliver(db, setup, body, code).catch(() => {
    log({ level: 'warn', msg: 'Company sign-up mail could not be sent.' });
  });
  return { id };
}

export async function confirm(db: Database, setup: SignUp, body: ConfirmCompanySignUpBody) {
  const { id, code, password } = body;
  if (code === undefined) {
    throw invalidCode();
  }
  if (password === undefined) {
    throw passwordRefused();
  }
  const { maxCompanies, maxTries } = setup.limits;
  const digest = await codeHash(id, code);
  let issuePass: IssueSignInPass | undefined;
  const result = await confirmCompanySignUp(
    db,
    {
      id,
      maxCompanies,
      maxTries,
      role: FIRST_ADMIN_ROLE,
      displayName: (email) => nameFrom(email).displayName,
    },
    {
      verify: (hash) => matchesCode(hash, digest),
      provision: async (person) => {
        issuePass = await provisionAdmin(setup.accounts, person, password);
      },
    },
  );
  if (result === 'invalid') {
    throw invalidCode();
  }
  if (result === 'full') {
    throw new ApiError('conflict', 'This site cannot accept more companies.', [
      { path: 'companies', message: 'full' },
    ]);
  }
  if (result !== 'created') {
    throw taken(await nextCompanySlug(db, result.taken));
  }
  // Start the short lifetime only after the company and admin have committed.
  try {
    const signInPass = issuePass?.();
    return { ok: true, ...(signInPass ? { signInPass } : {}) } as const;
  } catch {
    // The account is ready. The person can still sign in with the password they just chose.
    return { ok: true } as const;
  }
}
