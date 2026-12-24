import { randomUUID } from 'node:crypto';
import {
  type CheckCompanySignUpBody,
  type CompanySignUpBody,
  type ConfirmCompanySignUpBody,
} from '@open-lms/contracts';
import {
  checkCompanySignUp,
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
import { type InviteSetup } from '../invites/setup.js';
import { companySignUpMessage } from '../mail/company-sign-up.js';
import { connectorName } from '../mcp/settings.js';
import { type Mailer } from '../mail/mailer.js';
import { invalidCode, provisionAdmin, type AdminAccounts } from './accounts.js';
import { existingSignIn } from './existing.js';
import { firstLms } from './first-lms.js';
import { type SampleCourses } from '../sample-courses/settings.js';
import { giveToNewCompany } from '../sample-courses/give.js';
import { codeHash, matchesCode, newCode, newProof } from './code.js';
import { nameFrom } from './name.js';
import { MINUTE_MS, signUpLimits, type SignUpLimits } from './limits.js';
import { passwordRule, type PasswordRule } from './password-rule.js';

export interface SignUp {
  webOrigin: string;
  accounts: AdminAccounts;
  mailer: Mailer;
  limits: SignUpLimits;
  password: PasswordRule;
  sampleCourses?: SampleCourses;
}

function adminAccounts(accounts: SignInAccounts): accounts is AdminAccounts {
  return !!accounts.firstPassword && !!accounts.canSignIn;
}

export function signUpSetup(
  setup: InviteSetup,
  log: Log,
  sampleCourses?: SampleCourses,
): SignUp | undefined {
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
    const password = passwordRule(accounts, webOrigin);
    return { webOrigin, accounts, mailer, limits, password, sampleCourses };
  } catch (error) {
    log({ level: 'warn', msg: `COMPANY_SIGN_UP is off. ${(error as Error).message}` });
    return undefined;
  }
}

export const taken = (slug: string) =>
  new ApiError('conflict', 'That company address is taken.', [
    { path: 'body.slug', message: slug },
  ]);

// Account lookups and SMTP can take very different lengths of time. Neither is on the path
// to the public response. Everyone gets a code. Only the mail itself says what it will do.
async function deliver(db: Database, setup: SignUp, body: CompanySignUpBody, code: string) {
  const { accounts, mailer, limits } = setup;
  const known = (await companyEmailKnown(db, body.email)) || (await accounts.canSignIn(body.email));
  const message = companySignUpMessage({
    ...body,
    code,
    known,
    minutes: limits.minutes,
    lmsName: connectorName(process.env),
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

/**
 * A right code is swapped for the proof at once, so it works only once and cannot be tried again.
 * Someone with an account is signed in instead. If that account is in no LMS yet, the company they
 * typed is made first. Only a right code tells them apart.
 */
export async function check(
  db: Database,
  setup: SignUp,
  { body: { id, code }, log }: { body: CheckCompanySignUpBody; log: Log },
) {
  const { maxTries, minutes } = setup.limits;
  const proof = newProof();
  const digest = await codeHash(id, code);
  const person = await checkCompanySignUp(
    db,
    { id, maxTries, lifetimeMs: minutes * MINUTE_MS, codeHash: await codeHash(id, proof) },
    (hash) => matchesCode(hash, digest),
  );
  if (!person) {
    throw invalidCode();
  }
  const existing = await existingSignIn(setup, person, log);
  if (!existing) {
    return { proof };
  }
  const { signInId, answer } = existing;
  const made =
    signInId && !person.known ? await firstLms(db, setup, { signInId, person, log }) : 'has_one';
  if (made === 'taken' || made === 'full') {
    throw made === 'full' ? companiesFull() : taken(await nextCompanySlug(db, person.slug));
  }
  return answer;
}

export const companiesFull = () =>
  new ApiError('conflict', 'This site cannot accept more companies.', [
    { path: 'companies', message: 'full' },
  ]);

/** The body has exactly one of the two. Neither is taken on trust: the stored hash decides. */
const secretOf = ({ code, proof }: ConfirmCompanySignUpBody): string => proof ?? code ?? '';

function confirmed(issuePass: IssueSignInPass | undefined) {
  try {
    const signInPass = issuePass?.();
    return { ok: true, ...(signInPass ? { signInPass } : {}) } as const;
  } catch {
    // The account is ready. The person can still sign in with their password or a code.
    return { ok: true } as const;
  }
}

type Refused = Exclude<Awaited<ReturnType<typeof confirmCompanySignUp>>, 'created'>;

async function refusalOf(db: Database, result: Refused): Promise<ApiError> {
  if (result === 'invalid') {
    return invalidCode();
  }
  if (result === 'full') {
    return companiesFull();
  }
  return taken(await nextCompanySlug(db, result.taken));
}

export async function confirm(
  db: Database,
  setup: SignUp,
  body: ConfirmCompanySignUpBody,
  log: Log,
) {
  const { id, password } = body;
  if (password === undefined) {
    await setup.password.mayBeSkipped();
  }
  const { maxCompanies, maxTries } = setup.limits;
  const digest = await codeHash(id, secretOf(body));
  let issuePass: IssueSignInPass | undefined;
  let company = '';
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
        company = person.organisationId;
        issuePass = await provisionAdmin(setup.accounts, person, password);
      },
    },
  );
  if (result !== 'created') {
    throw await refusalOf(db, result);
  }
  await giveToNewCompany(db, company, setup.sampleCourses, log);
  // Start the short lifetime only after the company and admin have committed.
  return confirmed(issuePass);
}
