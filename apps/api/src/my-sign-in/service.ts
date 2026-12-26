import { needsCode, type MySignIn } from '@open-lms/contracts';
import {
  changeOwnSignIn,
  endGoogleLink,
  googleSince,
  lmsOfAccount,
  noteTwoStepOn,
  type Database,
  type OwnSignInAction,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { adminMfaRequired } from '../auth/settings.js';
import { signInOf } from '../auth/signed-in-at.js';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type OwnAccount, type OwnAccounts } from '../invites/accounts.js';
import { type AttemptCap } from '../invites/attempts.js';
import { passwordRefused, signInServerDown } from '../invites/refusals.js';
import { ownSignInMessage } from '../mail/own-sign-in.js';
import { type Mailer } from '../mail/mailer.js';
import { actorOf } from '../people/answer.js';
import { accountsShareLms } from '../my-lms/settings.js';
import { stateOf, type CodeNeed } from './state.js';

export interface MySignInDeps {
  db: () => Database;
  /** Undefined on an install whose accounts are kept elsewhere. */
  own: OwnAccounts | undefined;
  mailer: Mailer;
  changes: AttemptCap;
}

export interface Me {
  principal: Principal;
  requestId: string;
  log: Log;
}

const DAY_MS = 86_400_000;

const signInAgain = () =>
  new ApiError('sign_in_again', 'Sign in again to change this. It keeps your account safe.');
const notHere = () =>
  new ApiError('conflict', 'This cannot be changed here. Ask your administrator.');
const tooMany = () => new ApiError('too_many_requests', 'Too many tries. Wait a few minutes.');

/** What the sign-in server said stays in its own log line, by ids and never by what was typed. */
async function ask<T>(log: Log, job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    const reason = err instanceof Error ? err.message : 'unknown';
    log({ level: 'warn', msg: 'own sign-in: the sign-in server failed', reason });
    throw signInServerDown();
  }
}

// The change stands whether or not the mail arrives, and the answer does not wait for it.
function tell({ mailer }: MySignInDeps, { principal, log }: Me, action: OwnSignInAction): void {
  log({ level: 'info', msg: 'own sign-in changed', action });
  void mailer.send(ownSignInMessage(principal.email, action)).then(({ outcome }) => {
    if (outcome !== 'sent') {
      log({ level: 'warn', msg: 'own sign-in: the notice was not mailed', action, outcome });
    }
  });
}

// The account is one for all of its LMSs, so an admin role in any of them counts, not only here.
async function needOf(db: Database, principal: Principal): Promise<CodeNeed | undefined> {
  if (!adminMfaRequired(process.env)) {
    return undefined;
  }
  const subject = signInOf(principal)?.subject;
  if (subject === undefined) {
    return { required: false, byThemselves: false };
  }
  const { adminNeedsCode, roles } = principal;
  const held = (await lmsOfAccount(db, subject)).flatMap((lms) => lms.roles);
  return {
    required: adminNeedsCode !== undefined || [...roles, ...held].some(needsCode),
    byThemselves: adminNeedsCode === 'local' && accountsShareLms(process.env),
  };
}

/** A link from before the password they have now no longer opens anything, so it is not shown. */
async function googleOf(
  db: Database,
  subject: string,
  { passwordSince = 0 }: OwnAccount,
): Promise<Pick<MySignIn, 'google'>> {
  const since = await googleSince(db, subject);
  return since && since.getTime() >= passwordSince
    ? { google: { since: since.toISOString() } }
    : {};
}

async function look({ db, own }: MySignInDeps, { principal, log }: Me) {
  const moment = signInOf(principal);
  const account = own && moment && (await ask(log, () => own.look(moment.subject)));
  const need = await needOf(db(), principal);
  const state = stateOf(need, moment, account);
  const google = account && moment ? await googleOf(db(), moment.subject, account) : {};
  return { moment, account, need, state: { ...state, ...google } };
}

const isRecent = ({ twoStepSince: since = 0 }: OwnAccount): boolean => Date.now() - since < DAY_MS;

export async function readMine(deps: MySignInDeps, me: Me): Promise<MySignIn> {
  const { account, state } = await look(deps, me);
  // An authenticator from long before this feature is no news to anyone.
  if (adminMfaRequired(process.env) && account?.twoStepSince !== undefined && isRecent(account)) {
    const actor = actorOf(me.principal, me.requestId);
    if (await noteTwoStepOn(deps.db(), actor, new Date(account.twoStepSince))) {
      tell(deps, me, 'person.two_step_on');
    }
  }
  return state;
}

interface Change {
  allowed: (state: MySignIn) => boolean;
  action: (state: MySignIn) => OwnSignInAction;
  run: (own: OwnAccounts, id: string) => Promise<void>;
  /** What the account is like once `run` is through. */
  after: (account: OwnAccount) => OwnAccount;
}

/** One order for every change: who may, then how fresh, then how often, then the change. */
async function change(deps: MySignInDeps, me: Me, what: Change): Promise<MySignIn> {
  const { own } = deps;
  const { moment, account, need, state } = await look(deps, me);
  if (!own || !moment || !account || !what.allowed(state)) {
    throw notHere();
  }
  if (!state.fresh) {
    throw signInAgain();
  }
  // By account: the same person in another LMS must not get a second round of tries.
  if (!deps.changes.take(moment.subject)) {
    throw tooMany();
  }
  const action = what.action(state);
  const actor = actorOf(me.principal, me.requestId);
  const run = () => ask(me.log, () => what.run(own, moment.subject));
  if (!(await changeOwnSignIn(deps.db(), actor, action, run))) {
    throw notHere();
  }
  tell(deps, me, action);
  // Not read again: were the sign-in server to fail there, a change that was made would be
  // answered as one that was not.
  const updated = stateOf(need, moment, what.after(account));
  // Changing the password retires an earlier link. Turning off two-step sign-in leaves it alone.
  return action === 'person.two_step_off' && state.google
    ? { ...updated, google: state.google }
    : updated;
}

export const savePassword = (deps: MySignInDeps, me: Me, password: string): Promise<MySignIn> =>
  change(deps, me, {
    allowed: (state) => state.password.canChange,
    action: ({ password: { set } }) =>
      set ? 'person.password_changed' : 'person.password_created',
    run: async (own, id) => {
      const saved = await own.setPassword(id, password);
      if (!saved.ok) {
        throw passwordRefused(saved.rule);
      }
    },
    after: (account) => ({ ...account, password: true }),
  });

export const turnOffTwoStep = (deps: MySignInDeps, me: Me): Promise<MySignIn> =>
  change(deps, me, {
    allowed: (state) => state.twoStep?.canTurnOff === true,
    action: () => 'person.two_step_off',
    run: (own, id) => own.turnOffTwoStep(id),
    after: ({ password, managedHere }) => ({ password, managedHere }),
  });

/**
 * For an admin whose account no company's admin may change: has sign-in ask for the authenticator
 * they set up, in the way their role needs. It lets nobody in by itself. The role opens at the
 * next sign-in that proves the code.
 */
export async function countMyCode(deps: MySignInDeps, me: Me): Promise<MySignIn> {
  const { moment, state } = await look(deps, me);
  const { own } = deps;
  if (!own || !moment || state.twoStep?.forAdmin !== 'use') {
    throw notHere();
  }
  if (!deps.changes.take(moment.subject)) {
    throw tooMany();
  }
  await ask(me.log, () => own.askForCode(moment.subject));
  me.log({ level: 'info', msg: 'own sign-in: the code counts from now on' });
  return state;
}

/**
 * End the current link. An older sign-in may do it too, and doing it twice is no fault.
 */
export async function disconnectGoogle(deps: MySignInDeps, me: Me): Promise<MySignIn> {
  const moment = signInOf(me.principal);
  if (!moment?.subject) {
    throw notHere();
  }
  const { subject } = moment;
  const { own } = deps;
  // Prepare the answer before writing. The sign-in server can describe the other ways in,
  // but a temporary outage there must not stop someone disconnecting a local link.
  const account =
    own &&
    (await ask(me.log, () => own.look(subject)).catch((error: unknown) => {
      if (error instanceof ApiError && error.code === 'auth_unavailable') {
        return undefined;
      }
      throw error;
    }));
  const state = stateOf(await needOf(deps.db(), me.principal), moment, account);
  if (await endGoogleLink(deps.db(), actorOf(me.principal, me.requestId), subject)) {
    tell(deps, me, 'person.google_unlinked');
  }
  return state;
}
