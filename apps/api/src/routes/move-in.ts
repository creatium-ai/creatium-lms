import { MoveInBody, MoveInCanceled, MoveInStatus, MoveInTrouble } from '@open-lms/contracts';
import { readArrival, startArrival, type Arrival } from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { cancelMove, connectOldLms } from '../move-in/connect.js';
import { type MoveInDeps } from '../move-in/deps.js';
import { checkMail } from '../move-in/check-mail.js';
import { limitTries } from '../move/from-new-lms.js';

const PATH = '/admin/move-in';
const ACCESS = 'platform.manage';
const MOST_TRIES = 20;

const NONE: MoveInStatus = {
  step: 'none',
  company: null,
  trouble: null,
  file: null,
  rows: { copied: 0, total: 0 },
  files: { copied: 0, total: 0 },
  bytes: 0,
};

const nothing = () => new ApiError('not_found', 'No LMS is moving here.');
const tooLate = () =>
  new ApiError(
    'conflict',
    'It is too late to cancel: your old LMS may be closed already. If it never answers again, whoever runs this server can open your LMS here.',
  );

function statusOf(arrival: Arrival | undefined): MoveInStatus {
  if (!arrival) {
    return NONE;
  }
  const { step, company, trouble, counts, copiedRows, files, copiedFiles, bytes } = arrival;
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return {
    step,
    company,
    // A word from a newer version, after going back to this one, is still trouble.
    trouble: trouble === null ? null : MoveInTrouble.catch('broken').parse(trouble),
    file: arrival.troubleFile,
    rows: { copied: copiedRows, total },
    files: { copied: copiedFiles, total: files },
    bytes,
  };
}

function registerConnect(api: Api, deps: MoveInDeps): void {
  const slowDown = limitTries(MOST_TRIES);
  api.route({
    method: 'post',
    path: `${PATH}/connect`,
    access: ACCESS,
    whileMoveFinishes: true,
    body: MoveInBody,
    response: MoveInStatus,
    cacheControl: 'no-store',
    errors: [
      'not_found',
      'conflict',
      'validation_failed',
      'provider_unavailable',
      'too_many_requests',
    ],
    handler: async ({ principal, body, clientAddress }) => {
      slowDown(clientAddress);
      await connectOldLms(deps, principal, body);
      return statusOf(await readArrival(deps.db, principal.organisationId));
    },
  });
}

function registerStart(api: Api, deps: MoveInDeps): void {
  const slowDown = limitTries(MOST_TRIES);
  api.route({
    method: 'post',
    path: `${PATH}/start`,
    access: ACCESS,
    whileMoveFinishes: true,
    response: z.null(),
    status: 204,
    errors: ['not_found', 'conflict', 'too_many_requests'],
    handler: async ({ principal, clientAddress }) => {
      slowDown(clientAddress);
      const { organisationId, email } = principal;
      const arrival = await readArrival(deps.db, organisationId);
      if (arrival?.step === 'connected') {
        await checkMail(deps, email);
      }
      if (!(await startArrival(deps.db, organisationId))) {
        throw nothing();
      }
      return null;
    },
  });
}

/** Fetching a company from another LMS, for the first admin of a new one. */
export function registerMoveInRoutes(api: Api, deps: MoveInDeps | undefined): void {
  if (!deps) {
    return;
  }
  registerConnect(api, deps);
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: MoveInStatus,
    handler: async ({ principal }) =>
      statusOf(await readArrival(deps.db, principal.organisationId)),
  });
  registerStart(api, deps);
  api.route({
    method: 'delete',
    path: PATH,
    access: ACCESS,
    whileMoveFinishes: true,
    response: MoveInCanceled,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal }) => {
      const canceled = await cancelMove(deps, principal.organisationId);
      if (typeof canceled === 'string') {
        throw canceled === 'nothing' ? nothing() : tooLate();
      }
      return canceled;
    },
  });
}
