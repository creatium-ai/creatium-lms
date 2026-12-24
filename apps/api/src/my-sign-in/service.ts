import { type MySignIn } from '@open-lms/contracts';
import { changeOwnSignIn, noteTwoStepOn, type Database, type OwnSignInAction } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { signInOf } from '../auth/signed-in-at.js';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type OwnAccount, type OwnAccounts } from '../invites/accounts.js';
import { type AttemptCap } from '../invites/attempts.js';
import { passwordRefused, signInServerDown } from '../invites/refusals.js';
import { ownSignInMessage } from '../mail/own-sign-in.js';
import { type Mailer } from '../mail/mailer.js';
import { actorOf } from '../people/answer.js';
import { stateOf } from './state.js';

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

async function look({ own }: MySignInDeps, { principal, log }: Me) {
  const moment = signInOf(principal);
  const account = own && moment && (await ask(log, () => own.look(moment.subject)));
  return { moment, account, state: stateOf(principal, moment, account) };
}

const isRecent = ({ twoStepSince: since = 0 }: OwnAccount): boolean => Date.now() - since < DAY_MS;

export async function readMine(deps: MySignInDeps, me: Me): Promise<MySignIn> {
  const { account, state } = await look(deps, me);
  // An authenticator from long before this feature is no news to anyone.
  if (account?.twoStepSince !== undefined && isRecent(account)) {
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
}

/** One order for every change: who may, then how fresh, then how often, then the change. */
async function change(deps: MySignInDeps, me: Me, what: Change): Promise<MySignIn> {
  const { own } = deps;
  const { moment, state } = await look(deps, me);
  if (!own || !moment || !what.allowed(state)) {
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
  return (await look(deps, me)).state;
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
  });

export const turnOffTwoStep = (deps: MySignInDeps, me: Me): Promise<MySignIn> =>
  change(deps, me, {
    allowed: (state) => state.twoStep.canTurnOff,
    action: () => 'person.two_step_off',
    run: (own, id) => own.turnOffTwoStep(id),
  });
