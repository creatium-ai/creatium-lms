import {
  type GoogleSignInResponse,
  type InviteJoinBody,
  type InvitePasswordResponse,
  MyNameBody,
} from '@open-lms/contracts';
import { haveOwnSignIn } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { liveInviteOf } from '../invites/held.js';
import { linkedAccount, openAccount, REFUSED, type GoogleDeps } from './account.js';
import { type GooglePerson } from './provider.js';

/** Lets whoever holds a working link into the account that waits, as the page of the invite does. */
export type JoinInvite = (
  token: string,
  body: InviteJoinBody,
  log: Log,
) => Promise<InvitePasswordResponse>;

export interface InviteDeps extends GoogleDeps {
  join: JoinInvite;
  log: Log;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The first way into the account the invite made. False when it has one that is not ours. */
async function joined({ join, log }: InviteDeps, token: string, name?: string): Promise<boolean> {
  const displayName = MyNameBody.shape.displayName.safeParse(name).data;
  try {
    await join(token, displayName ? { name: displayName } : {}, log);
    return true;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'conflict') {
      return false;
    }
    throw err;
  }
}

/** Google has proved the address of the invite, and no account is tied to this Google account yet. */
async function joinByEmail(
  deps: InviteDeps,
  google: GooglePerson,
  { token, personId }: { token: string; personId: string },
): Promise<GoogleSignInResponse> {
  const account = await deps.proven.byEmail(google.email);
  if (account.state === 'unproven') {
    return { kind: 'code', email: google.email };
  }
  const ready =
    account.state !== 'ready' && (await joined(deps, token, google.name))
      ? await deps.proven.byEmail(google.email)
      : account;
  return ready.state === 'ready' ? openAccount(deps, google, ready, personId) : REFUSED;
}

/**
 * For the button on the page of an invite. Both the link and the address have to be right. The
 * company itself is joined afterwards, by the same step as with an emailed code.
 */
export async function joinWithGoogle(
  deps: InviteDeps,
  google: GooglePerson,
  token: string,
): Promise<GoogleSignInResponse> {
  const invite = await liveInviteOf(deps, token);
  if (await haveOwnSignIn(deps.db, [invite.organisationId])) {
    return REFUSED;
  }
  const linked = await linkedAccount(deps, google);
  if (linked === 'closed') {
    return REFUSED;
  }
  if (linked && same(linked.email, invite.email)) {
    return openAccount(deps, google, linked, invite.personId);
  }
  if (!same(google.email, invite.email)) {
    return { kind: 'other_email' };
  }
  if (linked || !google.runsMailbox) {
    return { kind: 'use_email' };
  }
  return joinByEmail(deps, google, { token, personId: invite.personId });
}
