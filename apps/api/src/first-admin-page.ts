import {
  ADMIN_ROLES,
  type FirstAdminBody,
  type FirstAdminState,
  type Role,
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
  now?: () => number;
}

const notOpen = (): ApiError =>
  new ApiError('conflict', 'The first admin account can no longer be created here');

const tooMany = (): ApiError =>
  new ApiError('too_many_requests', 'Too many tries. Wait a few minutes, then try again.');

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
    organisationName: 'My organisation',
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
 */
export function firstAdminPage({
  accounts,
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
  log({ level: 'info', msg: `${SETTING}: the first visitor can create the admin account` });
  return firstAdminPage({ accounts: { ...accounts, firstPassword } });
}
