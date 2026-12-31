import { DisconnectGoogleQuery, MyPasswordBody, MySignIn } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { attemptCap } from '../invites/attempts.js';
import { type InviteSetup } from '../invites/setup.js';
import {
  countMyCode,
  disconnectGoogle,
  type MySignInDeps,
  readMine,
  savePassword,
  turnOffTwoStep,
} from '../my-sign-in/service.js';

const CHANGES = { most: 5, windowMs: 15 * 60_000 };
const mine = { access: 'signed-in', response: MySignIn } as const;
const refusals = ['sign_in_again', 'conflict', 'too_many_requests', 'auth_unavailable'] as const;

// Every route acts on the caller only. Whose account it is comes from the token, never the input.
export function registerMySignInRoutes(api: Api, db: () => Database, invites: InviteSetup): void {
  const { accounts, mailer } = invites;
  const deps = { db, own: accounts.own, mailer, changes: attemptCap(CHANGES) };

  /** How the caller signs in, and what they may change about it here. */
  api.route({
    ...mine,
    method: 'get',
    path: '/me/sign-in',
    errors: ['auth_unavailable'],
    handler: (me) => readMine(deps, me),
  });

  /** The caller creates or changes their own password, soon after signing in. */
  api.route({
    ...mine,
    method: 'put',
    path: '/me/password',
    body: MyPasswordBody,
    errors: [...refusals],
    handler: ({ body, ...me }) => savePassword(deps, me, body.password),
  });

  /** An admin's own authenticator starts to count for their role, from the next sign-in. */
  api.route({
    ...mine,
    method: 'put',
    path: '/me/two-step',
    errors: ['conflict', 'too_many_requests', 'auth_unavailable'],
    handler: (me) => countMyCode(deps, me),
  });

  /** The caller stops being asked for an authenticator code, soon after signing in with one. */
  api.route({
    ...mine,
    method: 'delete',
    path: '/me/two-step',
    errors: [...refusals],
    handler: (me) => turnOffTwoStep(deps, me),
  });

  registerGoogleDisconnect(api, deps);
}

/** A Google account no longer opens the caller's account. */
function registerGoogleDisconnect(api: Api, deps: MySignInDeps): void {
  api.route({
    ...mine,
    method: 'delete',
    path: '/me/google',
    query: DisconnectGoogleQuery,
    errors: ['conflict', 'auth_unavailable'],
    handler: (me) => disconnectGoogle(deps, me, me.query.since),
  });
}
