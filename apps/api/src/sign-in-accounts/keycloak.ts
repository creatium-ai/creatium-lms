import { type Log } from '../http/request-context.js';
import {
  type CodeLater,
  type FirstPassword,
  type InvitedPerson,
  type PasswordChosen,
  type SignInAccounts,
} from '../invites/accounts.js';
import { adminCalls, type AdminCall } from './admin-api.js';
import { AccountsFault } from './fault.js';
import { type Http } from './http.js';
import { type AccountSettings } from './settings.js';
import { emailInvite, emailReady } from './invite-email.js';
import { tokenSource } from './token.js';
import {
  logFault,
  roleAtInvite,
  roleBeforePassword,
  roleLater,
  type RoleGiver,
} from './second-step.js';
import { createAccount, findAccount, hasWayIn, setPassword, type Account } from './users.js';

export interface KeycloakDeps {
  http: Http;
  log: Log;
  now?: () => number;
}

export interface KeycloakAccounts extends SignInAccounts {
  readonly firstPassword: FirstPassword;
  readonly codeLater: CodeLater;
}

// Longer than any sentence the server writes about a rule.
const RULE_AT_MOST = 200;

/** The server's sentence, unless it could give the password back to whoever typed it. */
const safeRule = (rule: string | undefined, password: string): string | undefined =>
  rule !== undefined && rule.length <= RULE_AT_MOST && !rule.includes(password) ? rule : undefined;

/** Runs one job for one person. A fault is logged by ids, step and status, and thrown on. */
async function logged<T>(log: Log, { personId }: InvitedPerson, job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (err) {
    if (err instanceof AccountsFault) {
      logFault(log, 'invite account request failed', personId, err);
    }
    throw err;
  }
}

async function ensure({ call, log }: RoleGiver, person: InvitedPerson, settings: AccountSettings) {
  const found = await findAccount(call, person.email);
  const outcome = found
    ? 'exists'
    : await createAccount(call, person, emailInvite(call, settings, person));
  log({ level: 'info', msg: `invite account ${outcome}`, personId: person.personId });
  return found;
}

/** The account a first password can be set on, or why there is none. */
async function waiting(
  call: AdminCall,
  person: InvitedPerson,
  settings: AccountSettings,
): Promise<Account | 'none' | 'ready'> {
  const account = await findAccount(call, person.email);
  if (!account) {
    return 'none';
  }
  if ((await hasWayIn(call, account)) || (await emailReady(call, settings, person, account))) {
    return 'ready';
  }
  return person.methods?.password === false ? 'none' : account;
}

async function setFirst(call: AdminCall, id: string, password: string): Promise<PasswordChosen> {
  const set = await setPassword(call, id, password);
  return set.ok ? set : { ok: false, refused: 'rules', rule: safeRule(set.rule, password) };
}

function firstPassword(giver: RoleGiver, settings: AccountSettings): FirstPassword {
  const { call, log } = giver;
  const find = (person: InvitedPerson) =>
    !person.methods?.password && person.methods?.emailCode === false
      ? Promise.resolve('ready' as const)
      : logged(log, person, () => waiting(call, person, settings));
  return {
    stateOf: async (person) => {
      const account = await find(person);
      return typeof account === 'string' ? account : 'needs_password';
    },
    choose: async (person, password) => {
      const account = await find(person);
      if (typeof account === 'string') {
        return { ok: false, refused: account };
      }
      if (person.secondStep) {
        await roleBeforePassword(giver, person.personId, account);
      }
      return logged(log, person, () => setFirst(call, account.id, password));
    },
  };
}

/**
 * Sign-in accounts on a Keycloak realm, through its Admin REST API as a service client. An
 * invite never changes an account that can be signed in to; only a role given to that person
 * later does, and then only by adding the role for a one-time code. One that cannot yet gets its first password
 * once, and before that the role for a one-time code when the person's roles need one.
 */
export function keycloakAccounts(settings: AccountSettings, deps: KeycloakDeps): KeycloakAccounts {
  const { http, log, now } = deps;
  const call = adminCalls(settings, http, tokenSource(settings, http, now));
  const giver: RoleGiver = { call, log, role: settings.adminRole };
  return {
    ensureFor: async (person) => {
      if (person.methods?.password === false && !person.methods.emailCode) {
        return;
      }
      const found = await logged(log, person, () => ensure(giver, person, settings));
      if (person.secondStep) {
        await roleAtInvite(giver, person, found);
      }
    },
    firstPassword: firstPassword(giver, settings),
    codeLater: { serverRole: giver.role, turnOn: (person) => roleLater(giver, person) },
  };
}
