import { type ErrorRequestHandler, type RequestHandler, type Response } from 'express';
import {
  CHOICE_EXPIRED,
  companyLimitMessage,
  MOVE_FINISHING_MESSAGE,
  MOVE_WAITING_MESSAGE,
  NOT_SEEN,
  type ErrorBody,
} from '@open-lms/contracts';
import {
  ChoiceExpiredError,
  CompanyClosedError,
  CompanyLimitError,
  faultOf,
  MoveFinishingError,
  UnseenNameError,
} from '@open-lms/db';
import { ApiError, framesOf, reasonOf } from '../errors.js';
import { databaseUnavailable } from './database-unavailable.js';
import { requestIdOf, type Log } from './request-context.js';

export const addressNotFound = () => new ApiError('not_found', 'There is nothing at this address');

export const notFound: RequestHandler = (_req, _res, next) => next(addressNotFound());

// The router marks a path it could not decode this way. Body errors are mapped where the body
// is read, so nothing a handler throws is mistaken for a fault in the request.
export const unreadablePath = (err: unknown): boolean =>
  err instanceof URIError && (err as { status?: unknown }).status === 400;

function fromRouter(err: unknown): ApiError | undefined {
  if (unreadablePath(err)) {
    return new ApiError('validation_failed', 'The address could not be read');
  }
  return undefined;
}

// Postgres stopped the statement to let another change through: a lock it waited too long for,
// a deadlock, or a snapshot that went stale. Nothing was written, and asking again is the cure.
const GAVE_WAY = new Set(['55P03', '40P01', '40001']);

export const gaveWay = (err: unknown): boolean => GAVE_WAY.has(faultOf(err).code ?? '');

function fromDatabase(err: unknown): ApiError | undefined {
  if (err instanceof ChoiceExpiredError) {
    return new ApiError('validation_failed', CHOICE_EXPIRED, [
      { path: 'content.choiceId', message: CHOICE_EXPIRED },
    ]);
  }
  if (err instanceof CompanyClosedError) {
    return new ApiError('company_closed', err.message);
  }
  if (err instanceof MoveFinishingError) {
    return err.waits
      ? new ApiError('move_waiting', MOVE_WAITING_MESSAGE)
      : new ApiError('move_finishing', MOVE_FINISHING_MESSAGE);
  }
  if (err instanceof CompanyLimitError) {
    const { kind, limit, refused } = err;
    return new ApiError(`company_${kind}_limit`, companyLimitMessage(kind, limit, refused));
  }
  if (err instanceof UnseenNameError) {
    const details = [{ path: `body.${err.path}`, message: NOT_SEEN }];
    return new ApiError('validation_failed', 'Some of the input is not valid', details);
  }
  if (!gaveWay(err)) {
    return undefined;
  }
  const message = 'Another change is being made right now. Try again.';
  return new ApiError('conflict', message, undefined, { cause: err });
}

/** What the caller is told about a failure: an `ApiError` as it is, anything else as internal. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) {
    return err;
  }
  return (
    fromRouter(err) ??
    databaseUnavailable(err) ??
    fromDatabase(err) ??
    new ApiError('internal', 'Something went wrong', undefined, { cause: err })
  );
}

const limitDetails = (err: unknown) =>
  err instanceof CompanyLimitError ? { limit: err.limit, refused: err.refused } : {};

export function setRetryAfter(res: Response, { retryAfterMs }: ApiError): void {
  if (retryAfterMs !== undefined) {
    res.set('Retry-After', String(Math.max(1, Math.ceil(retryAfterMs / 1000))));
  }
}

function setHeaders(res: Response, known: ApiError): void {
  res.set('Cache-Control', 'no-store');
  if (known.status === 401 && !res.get('WWW-Authenticate')) {
    res.set('WWW-Authenticate', res.locals.mcpChallenge ?? 'Bearer');
  }
  setRetryAfter(res, known);
}

/** Answers every failure in one shape. Only what an `ApiError` says reaches the caller. */
export function errorHandler(log: Log): ErrorRequestHandler {
  return function answerError(err, _req, res, next) {
    const known = toApiError(err);
    const requestId = requestIdOf(res);
    if (known.cause !== undefined && !res.locals.mcpChallenge) {
      const failed = known.status >= 500;
      const stack = failed ? framesOf(known.cause) : undefined;
      log({
        level: failed ? 'error' : 'info',
        msg: 'request failed',
        reqId: requestId,
        code: known.code,
        error: reasonOf(known.cause),
        ...(stack ? { stack } : {}),
      });
    }
    if (res.headersSent) {
      next(err);
      return;
    }
    setHeaders(res, known);
    const body: ErrorBody = {
      error: {
        code: known.code,
        message: known.message,
        details: known.details,
        requestId,
        ...limitDetails(err),
      },
    };
    res.status(known.status).json(body);
  };
}
