import { type InviteJoinBody, type InvitePasswordResponse } from '@open-lms/contracts';
import { nameInvitedPerson, type OpenInvite } from '@open-lms/db';
import { type PasswordRule } from '../company-sign-up/password-rule.js';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type AtOnce } from '../scorm/content/at-once.js';
import {
  secondStepFor,
  type InvitedPerson,
  type JoinByInvite,
  type PasswordChosen,
  type SignInAccounts,
} from './accounts.js';
import { type AttemptCap } from './attempts.js';
import { liveInviteOf, type LinkDeps } from './held.js';
import { joiningName } from './name.js';
import { noPasswordHere, passwordRefused, signInServerDown, tooManyTries } from './refusals.js';

export const personOf = (found: OpenInvite): InvitedPerson => ({
  personId: found.personId,
  organisationId: found.organisationId,
  email: found.email,
  secondStep: secondStepFor(found.roles.map(({ role }) => role)),
});

export interface AccountDeps {
  accounts: SignInAccounts;
  log: Log;
}

/** What keeps one link from being tried over and over, or twice at the same moment. */
export interface PasswordGuard {
  tries: AttemptCap;
  oneAtATime: AtOnce;
}

export interface JoinDeps extends LinkDeps, AccountDeps {
  guard: PasswordGuard;
  rule: PasswordRule;
}

type Refused = Extract<PasswordChosen, { ok: false }>;

const refusalOf = (outcome: Refused): ApiError =>
  outcome.refused === 'rules' ? passwordRefused(outcome.rule) : noPasswordHere(outcome.refused);

// One at a time for an invite, so two requests cannot both find the account without a way in.
async function ask(
  { guard }: JoinDeps,
  join: JoinByInvite,
  found: OpenInvite,
  { name, password }: InviteJoinBody,
): Promise<PasswordChosen> {
  const person = { ...personOf(found), name: joiningName(found, name).account };
  try {
    return await guard.oneAtATime(found.inviteId, () => join(person, password));
  } catch (err) {
    throw err instanceof ApiError ? err : signInServerDown();
  }
}

/** The person is in by now, so nothing here may answer that they are not. */
async function finish(
  { db, log }: JoinDeps,
  found: OpenInvite,
  typed: string | undefined,
  issue: (() => string | undefined) | undefined,
): Promise<InvitePasswordResponse> {
  const { personId, inviteId } = found;
  try {
    if (found.takesName) {
      await nameInvitedPerson(db, found, joiningName(found, typed).displayName);
    }
    const signInPass = issue?.();
    return { account: 'ready', ...(signInPass ? { signInPass } : {}) };
  } catch {
    log({ level: 'warn', msg: 'invite joined without its name or pass', personId, inviteId });
    return { account: 'ready' };
  }
}

/**
 * Lets whoever holds a working link into the account that waits for them, and answers a pass that
 * signs them in this once. The link is checked first, so one that does not work never reaches the
 * sign-in server, and a try is counted before the server is asked. An account that has a way in
 * already is never changed and gets no pass.
 */
export async function joinThroughLink(
  deps: JoinDeps,
  token: string,
  body: InviteJoinBody,
): Promise<InvitePasswordResponse> {
  const found = await liveInviteOf(deps, token);
  const ids = { personId: found.personId, inviteId: found.inviteId };
  const refuse = (reason: string, error: ApiError): never => {
    deps.log({ level: 'info', msg: 'invite password refused', ...ids, reason });
    throw error;
  };
  const { join } = deps.accounts;
  if (!join) {
    return refuse('none', noPasswordHere('none'));
  }
  if (!deps.guard.tries.take(found.inviteId)) {
    return refuse('too_many', tooManyTries());
  }
  if (body.password === undefined) {
    await deps.rule.mayBeSkipped();
  }
  const outcome = await ask(deps, join, found, body);
  if (!outcome.ok) {
    return refuse(outcome.refused, refusalOf(outcome));
  }
  const how = body.password === undefined ? 'invite joined by code' : 'invite password set';
  deps.log({ level: 'info', msg: how, ...ids });
  return finish(deps, found, body.name, outcome.issueSignInPass);
}
