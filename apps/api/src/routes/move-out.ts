import {
  ConnectMoveBody,
  ConnectMoveResponse,
  MOVE_CODE_MINUTES,
  MoveKeyBody,
  MoveOutStatus,
  NewMoveCode,
} from '@open-lms/contracts';
import {
  cancelMoveByKey,
  cancelMoveOut,
  connectMove,
  makeMoveCode,
  pauseForMove,
  readMoveOut,
  type Database,
  type MoveOut,
} from '@open-lms/db';
import { z } from 'zod';
import { isFresh, signInOf } from '../auth/signed-in-at.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { attemptCap } from '../invites/attempts.js';
import { hashOf, newLinkSecret } from '../invites/link.js';
import { actorOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const PATH = '/admin/move';
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);
const LIMIT = { most: 60, windowMs: 15 * 60_000 };

const forbidden = () => new ApiError('forbidden', 'You are not allowed to do this');
/** One sentence for every reason, so nobody learns which codes there are. */
const wrongCode = () =>
  new ApiError('not_found', 'This code does not work. Make a new one in your old LMS.');
const noMove = () => new ApiError('not_found', 'This move has ended. Start it again.');

function statusOf(move: MoveOut | undefined): MoveOutStatus {
  if (!move) {
    return { state: 'none', expiresAt: null };
  }
  if (move.connectedAt) {
    return { state: 'connected', expiresAt: null };
  }
  const state = move.codeExpired ? 'code_expired' : 'code_ready';
  return { state, expiresAt: move.codeExpiresAt.toISOString() };
}

function registerCode(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: `${PATH}/code`,
    access: ACCESS,
    response: NewMoveCode,
    status: 201,
    cacheControl: 'no-store',
    errors: ['sign_in_again'],
    handler: async ({ principal, requestId }) => {
      if (!isFresh(signInOf(principal), Date.now())) {
        throw new ApiError('sign_in_again', 'Sign in again to move this LMS. It keeps it safe.');
      }
      const { value: code, hash: codeHash } = newLinkSecret();
      const actor = actorOf(principal, requestId);
      const made = await makeMoveCode(db(), actor, policy, {
        codeHash,
        lifetimeMinutes: MOVE_CODE_MINUTES,
      });
      if (!made) {
        throw forbidden();
      }
      return { code, expiresAt: made.expiresAt.toISOString() };
    },
  });
}

/** For the admin of the company that moves. */
function registerAdmin(api: Api, db: () => Database): void {
  registerCode(api, db);
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: MoveOutStatus,
    handler: async ({ principal }) => statusOf(await readMoveOut(db(), principal.organisationId)),
  });
  api.route({
    method: 'delete',
    path: PATH,
    access: ACCESS,
    response: z.null(),
    status: 204,
    handler: async ({ principal, requestId }) => {
      const result = await cancelMoveOut(db(), actorOf(principal, requestId), policy);
      if (result === 'not_allowed') {
        throw forbidden();
      }
      return null;
    },
  });
}

const fromNewLms = {
  method: 'post',
  access: 'public',
  cacheControl: 'no-store',
  errors: ['not_found', 'too_many_requests', 'company_closed'],
} as const;

type SlowDown = (address: string) => void;

function registerKeyRoutes(api: Api, db: () => Database, slowDown: SlowDown): void {
  const byKey = (
    path: string,
    act: (keyHash: string, requestId: string) => Promise<string>,
  ): void =>
    api.route({
      ...fromNewLms,
      path,
      body: MoveKeyBody,
      response: z.null(),
      status: 204,
      handler: async ({ body, clientAddress, requestId }) => {
        slowDown(clientAddress);
        if ((await act(hashOf(body.key), requestId)) === 'unknown') {
          throw noMove();
        }
        return null;
      },
    });
  byKey('/move/pause', (hash, requestId) => pauseForMove(db(), hash, { requestId, policy }));
  byKey('/move/cancel', (hash, requestId) => cancelMoveByKey(db(), hash, requestId));
}

/** For the new LMS. It has no account here: the code, and then the key, say what it may do. */
function registerNewLms(api: Api, db: () => Database): void {
  const tries = attemptCap(LIMIT);
  const slowDown: SlowDown = (address) => {
    if (!tries.take(address)) {
      throw new ApiError('too_many_requests', 'Too many tries. Wait a few minutes.');
    }
  };
  api.route({
    ...fromNewLms,
    path: '/move/connect',
    body: ConnectMoveBody,
    response: ConnectMoveResponse,
    handler: async ({ body, clientAddress, requestId }) => {
      slowDown(clientAddress);
      const { value: key, hash: keyHash } = newLinkSecret();
      const secrets = { codeHash: hashOf(body.code), keyHash };
      const connected = await connectMove(db(), secrets, { requestId, policy });
      if (!connected) {
        throw wrongCode();
      }
      return { key, company: connected.company };
    },
  });
  registerKeyRoutes(api, db, slowDown);
}

/**
 * Moving a company to a server of its own. Only our shared LMS turns it on, with MOVE_OUT=true.
 * Everywhere else the routes do not exist.
 */
export function registerMoveOutRoutes(api: Api, db: () => Database): void {
  if (process.env.MOVE_OUT !== 'true') {
    return;
  }
  registerAdmin(api, db);
  registerNewLms(api, db);
}
