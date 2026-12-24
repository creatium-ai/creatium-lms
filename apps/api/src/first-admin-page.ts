import { createHash, timingSafeEqual } from 'node:crypto';
import {
  ADMIN_ROLES,
  FIRST_ADMIN_LIMITS,
  type FirstAdminBody,
  type FirstAdminState,
  type Role,
  UNNAMED_ORGANISATION,
} from '@open-lms/contracts';
import { bootstrapFirstAdmin, firstAdminStanding, type Database } from '@open-lms/db';
import { ApiError } from './errors.js';
import { type Log } from './http/request-context.js';
import {
  secondStepFor,
  type FirstPassword,
  type InvitedPerson,
  type SignInAccounts,
} from './invites/accounts.js';
import { attemptCap, type AttemptLimit } from './invites/attempts.js';
import { passwordRefused, signInServerDown } from './invites/refusals.js';
import { atMostAtOnce } from './scorm/content/at-once.js';

type Env = Readonly<Record<string, string | undefined>>;

const SETTING = 'FIRST_ADMIN_PAGE';
const CODE = 'FIRST_ADMIN_CODE';
const CODE_MIN = 16;
const ROLE: Role = 'it_admin';
const HOUR_MS = 60 * 60_000;
const OPEN_MS = 4 * HOUR_MS;
const TRIES: AttemptLimit = { most: 20, windowMs: 15 * 60_000 };
const ONE = 'first admin';

export interface FirstAdminPage {
  state(db: Database): Promise<FirstAdminState>;
  /** Answers the id of the admin's organisation. */
  create(db: Database, log: Log, wanted: FirstAdminBody): Promise<string>;
}

export interface FirstAdminPageDeps {
  accounts: SignInAccounts & { firstPassword: FirstPassword };
  /** What the link of the install carries. Without one, whoever comes first may go ahead. */
  code?: string;
  now?: () => number;
}

const notOpen = (): ApiError =>
  new ApiError('conflict', 'The first admin account can no longer be created here');

const noCode = (): ApiError =>
  new ApiError('forbidden', 'Open the link that the install printed at its end');

const tooMany = (): ApiError =>
  new ApiError('too_many_requests', 'Too many tries. Wait a few minutes, then try again.');

const digest = (text: string): Buffer => createHash('sha256').update(text).digest();

const matches = (wanted: string | undefined, given = ''): boolean =>
  wanted === undefined || timingSafeEqual(digest(wanted), digest(given));

const personWith = (email: string, ids: { personId: string; organisationId: string }) => ({
  ...ids,
  email,
  secondStep: secondStepFor([ROLE]),
});

/** The sign-in server's own fault is logged where it is asked, so only its answer is given here. */
async function asked<T>(question: Promise<T>): Promise<T> {
  try {
    return await question;
  } catch {
    throw signInServerDown();
  }
}

type Accounts = FirstAdminPageDeps['accounts'];

/** Whether the install has its admin. An account whose password was refused is still open. */
async function taken(db: Database, { firstPassword }: Accounts): Promise<boolean> {
  const standing = await firstAdminStanding(db);
  if (standing.kind !== 'waiting') {
    return standing.kind === 'taken';
  }
  const { email, ...ids } = standing;
  return (await asked(firstPassword.stateOf(personWith(email, ids)))) === 'ready';
}

async function grant(
  db: Database,
  { firstPassword }: Accounts,
  email: string,
): Promise<InvitedPerson> {
  // An account that can be signed in to is somebody's already. It never becomes admin from here.
  const nobody = personWith(email, { personId: ONE, organisationId: '' });
  if ((await asked(firstPassword.stateOf(nobody))) === 'ready') {
    throw notOpen();
  }
  await bootstrapFirstAdmin(db, {
    email,
    organisationName: UNNAMED_ORGANISATION,
    role: ROLE,
    adminRoles: ADMIN_ROLES,
  });
  const standing = await firstAdminStanding(db);
  if (standing.kind !== 'waiting' || standing.email !== email) {
    throw notOpen();
  }
  const { personId, organisationId } = standing;
  return personWith(email, { personId, organisationId });
}

/** Makes the admin and their sign-in account, and gives back who it is. */
async function createAdmin(
  db: Database,
  accounts: Accounts,
  { email, firstName, lastName, password }: FirstAdminBody,
): Promise<InvitedPerson> {
  const person = await grant(db, accounts, email);
  await asked(accounts.ensureFor({ ...person, name: { firstName, lastName } }));
  const chosen = await asked(accounts.firstPassword.choose(person, password));
  if (!chosen.ok) {
    throw chosen.refused === 'rules' ? passwordRefused(chosen.rule) : notOpen();
  }
  return person;
}

/**
 * Lets whoever opens a new install create the first admin's account, once. It is open only while
 * nobody but that one person exists and they have no password, and for a few hours from the start
 * of the API: opening it again takes a restart, which only who runs the install can do.
 * With a code, only who has the install's link can use it.
 */
export function firstAdminPage({
  accounts,
  code,
  now = () => Date.now(),
}: FirstAdminPageDeps): FirstAdminPage {
  const until = now() + OPEN_MS;
  const tries = attemptCap(TRIES, now);
  const oneAtATime = atMostAtOnce(1);
  let done = false;

  const state = async (db: Database): Promise<FirstAdminState> => {
    done ||= await taken(db, accounts);
    if (done) {
      return 'done';
    }
    return now() < until ? 'open' : 'closed';
  };

  const create = async (db: Database, log: Log, wanted: FirstAdminBody): Promise<string> => {
    if ((await state(db)) !== 'open') {
      throw notOpen();
    }
    // Before the tries are counted, so nobody without the link can use them up.
    if (!matches(code, wanted.code)) {
      throw noCode();
    }
    if (!tries.take(ONE)) {
      throw tooMany();
    }
    const { personId, organisationId } = await createAdmin(db, accounts, wanted);
    done = true;
    log({ level: 'info', msg: 'first admin account created', personId });
    return organisationId;
  };

  return { state, create: (...given) => oneAtATime(ONE, () => create(...given)) };
}

// A short code could be guessed. Too short stops the start: ignoring it would leave the page open.
function codeOf(env: Env): string | undefined {
  const code = env[CODE]?.trim() || undefined;
  if (code !== undefined && (code.length < CODE_MIN || code.length > FIRST_ADMIN_LIMITS.code)) {
    throw new Error(`${CODE} needs ${CODE_MIN} to ${FIRST_ADMIN_LIMITS.code} characters`);
  }
  return code;
}

const on = (env: Env): boolean => env[SETTING]?.trim() === 'true';

/**
 * Off unless `FIRST_ADMIN_PAGE` is true. An install that names its first admin itself, or that
 * makes no sign-in accounts, has nothing to create here and says so once.
 */
export function startFirstAdminPage(
  env: Env,
  accounts: SignInAccounts,
  log: Log,
): FirstAdminPage | undefined {
  if (!on(env)) {
    return undefined;
  }
  const { firstPassword } = accounts;
  const named = !!env.BOOTSTRAP_ADMIN_EMAIL?.trim();
  if (named || !firstPassword) {
    const why = named
      ? 'BOOTSTRAP_ADMIN_EMAIL names the first admin'
      : 'this install makes no sign-in accounts (SIGN_IN_ACCOUNTS_URL)';
    log({ level: 'warn', msg: `${SETTING} is off: ${why}` });
    return undefined;
  }
  const code = codeOf(env);
  const who = code ? 'whoever has the link of this install' : 'the first visitor';
  log({ level: 'info', msg: `${SETTING}: ${who} can create the admin account` });
  return firstAdminPage({ accounts: { ...accounts, firstPassword }, code });
}
