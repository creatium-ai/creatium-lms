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
  finishMoveOut,
  makeMoveCode,
  pauseForMove,
  readMoveOut,
  type Database,
  type MoveKey,
  type MoveOut,
} from '@open-lms/db';
import { z } from 'zod';
import { isFresh, signInOf } from '../auth/signed-in-at.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { hashOf, newLinkSecret } from '../invites/link.js';
import { actorOf } from '../people/answer.js';
import {
  fromNewLms,
  keyOf,
  limitTries,
  noMove,
  sentOr,
  type SlowDown,
} from '../move/from-new-lms.js';
import { peoplePolicy } from '../people/policy.js';
import { type MediaStore } from '../storage/media-store.js';
import { registerMoveSendRoutes } from './move-send.js';

const PATH = '/admin/move';
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);
const MOST_TRIES = 60;

const forbidden = () => new ApiError('forbidden', 'You are not allowed to do this');
/** One sentence for every reason, so nobody learns which codes there are. */
const wrongCode = () =>
  new ApiError('not_found', 'This code does not work. Make a new one in your old LMS.');

/** Nobody may take this for a canceled move: the new LMS has the only copy in use. */
const alreadyFinished = () =>
  new ApiError('conflict', 'This move is finished. The old LMS stays closed, so keep the new one.');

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

function registerKeyRoutes(api: Api, db: () => Database, slowDown: SlowDown): void {
  const byKey = (path: string, act: (key: MoveKey, requestId: string) => Promise<string>): void =>
    api.route({
      ...fromNewLms,
      path,
      body: MoveKeyBody,
      response: z.null(),
      status: 204,
      errors: [...fromNewLms.errors, 'conflict'],
      handler: async ({ body, clientAddress, requestId }) => {
        slowDown(clientAddress);
        if ((await act(keyOf(body), requestId)) === 'unknown') {
          throw noMove();
        }
        return null;
      },
    });
  byKey('/move/pause', (key, requestId) => pauseForMove(db(), key, { requestId, policy }));
  byKey('/move/finish', async (key, requestId) =>
    sentOr(await finishMoveOut(db(), key, { requestId, policy })),
  );
  byKey('/move/cancel', async ({ keyHash }, requestId) => {
    const answer = await cancelMoveByKey(db(), keyHash, requestId);
    if (answer === 'finished') {
      throw alreadyFinished();
    }
    return answer;
  });
}

/** For the new LMS. It has no account here: the code, and then the key, say what it may do. */
function registerNewLms(api: Api, db: () => Database): void {
  const slowDown = limitTries(MOST_TRIES);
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
export function registerMoveOutRoutes(api: Api, db: () => Database, media?: MediaStore): void {
  if (process.env.MOVE_OUT !== 'true') {
    return;
  }
  registerAdmin(api, db);
  registerNewLms(api, db);
  registerMoveSendRoutes(api, db, media);
}
