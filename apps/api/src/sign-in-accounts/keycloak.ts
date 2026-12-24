import { type Log } from '../http/request-context.js';
import {
  type ByCode,
  type CodeLater,
  type FirstPassword,
  type InvitedPerson,
  type IssueSignInPass,
  type PasswordChosen,
  type SignInAccounts,
} from '../invites/accounts.js';
import { adminCalls, type AdminCall } from './admin-api.js';
import { openByCode } from './by-code.js';
import { isInUse } from './by-code-role.js';
import { codeIsOffered } from './code-page.js';
import { passForExisting } from './existing.js';
import { AccountsFault } from './fault.js';
import { type Http } from './http.js';
import { ownAccounts } from './own.js';
import { ruleToShow } from './password-words.js';
import { type AccountSettings } from './settings.js';
import { signInPass } from './sign-in-pass.js';
import { tokenSource } from './token.js';
import {
  logFault,
  roleAtInvite,
  roleBeforePassword,
  roleLater,
  type RoleGiver,
} from './second-step.js';
import { createAccount, createdUserId, findAccount, setPassword, type Account } from './users.js';

export interface KeycloakDeps {
  http: Http;
  log: Log;
  now?: () => number;
  /** Opens the public sign-in page. */
  fetch?: typeof fetch;
}

export interface KeycloakAccounts extends SignInAccounts {
  canSignIn(email: string): Promise<boolean>;
  readonly firstPassword: FirstPassword;
  readonly byCode: ByCode;
  readonly codeLater: CodeLater;
}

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

async function ensure({ call, log }: RoleGiver, person: InvitedPerson) {
  const found = await findAccount(call, person.email);
  const { outcome, location } = found
    ? { outcome: 'exists', location: undefined }
    : await createAccount(call, person.email, person.name);
  log({ level: 'info', msg: `invite account ${outcome}`, personId: person.personId });
  return { found, location };
}

/** The account a first password can be set on, or why there is none. */
async function waiting(
  call: AdminCall,
  person: Pick<InvitedPerson, 'email' | 'mailboxProven'>,
): Promise<Account | 'none' | 'ready'> {
  const account = await findAccount(call, person.email);
  if (!account) {
    return 'none';
  }
  return (await isInUse(call, account, person)) ? 'ready' : account;
}

async function setFirst(call: AdminCall, id: string, password: string): Promise<PasswordChosen> {
  const set = await setPassword(call, id, password);
  return set.ok ? set : { ok: false, refused: 'rules', rule: ruleToShow(set.rule, password) };
}

interface CreatedAccount {
  id: string;
  issueSignInPass: IssueSignInPass;
}

function firstPassword(giver: RoleGiver, created?: CreatedAccount): FirstPassword {
  const { call, log } = giver;
  const find = (person: InvitedPerson) => logged(log, person, () => waiting(call, person));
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
      if (created && account.id !== created.id) {
        return { ok: false, refused: 'none' };
      }
      if (person.secondStep) {
        await roleBeforePassword(giver, person.personId, account);
      }
      const chosen = await logged(log, person, () => setFirst(call, account.id, password));
      return chosen.ok && created ? { ok: true, issueSignInPass: created.issueSignInPass } : chosen;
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
      const { found, location } = await logged(log, person, () => ensure(giver, person));
      if (person.secondStep) {
        await roleAtInvite(giver, person, found);
      }
      const id = createdUserId(location, settings);
      if (id) {
        return firstPassword(giver, { id, issueSignInPass: () => signInPass(settings, id) });
      }
    },
    // Asked for an address nobody here has. The mail that follows proves whose mailbox it is.
    canSignIn: async (email) => (await waiting(call, { email, mailboxProven: true })) === 'ready',
    passFor: (email) => passForExisting(call, settings, email),
    byCode: {
      offered: (webOrigin) => codeIsOffered(settings, webOrigin, deps.fetch),
      open: (person) => openByCode(giver, settings, person),
    },
    own: ownAccounts(call, settings.adminRole),
    firstPassword: firstPassword(giver),
    codeLater: { serverRole: giver.role, turnOn: (person) => roleLater(giver, person) },
  };
}
