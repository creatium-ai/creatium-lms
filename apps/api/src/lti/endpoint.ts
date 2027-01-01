import {
  urlencoded,
  Router,
  type ErrorRequestHandler,
  type Express,
  type Request,
  type Response,
} from 'express';
import { ApiError, codeOf, framesOf, reasonOf } from '../errors.js';
import { databaseUnavailable } from '../http/database-unavailable.js';
import { setRetryAfter } from '../http/error-handler.js';
import { requestLog } from '../http/request-context.js';
import { type LtiContext } from './context.js';
import { registerGradeEndpoints } from './ags-endpoints.js';
import { AGAIN, NOT_NOW, registerLaunchEndpoints } from './launch-endpoints.js';
import { answerOAuthError, answerPage, isBodyFault, launchIdOf, UUID } from './http.js';
import { choiceReturn } from './choice-return.js';

import { registerTokenEndpoint } from './token-endpoint.js';

const isBrowser = (path: string) =>
  path === '/start' || path === '/auth' || /^\/return\/[^/]+\/?$/i.test(path);
function returnId(path: string) {
  const id = path.split('/')[2];
  return id && UUID.test(id) ? id : undefined;
}

// A body that cannot be read is the sender's fault, answered in the format it was talking in.
const bodyFaults =
  (ctx: () => LtiContext): ErrorRequestHandler =>
  (err: unknown, req, res, next) => {
    if (!isBodyFault(err)) {
      next(err);
    } else if (req.path === '/token') {
      answerOAuthError(res, 400, 'invalid_request', 'The request body could not be read');
    } else if (isBrowser(req.path)) {
      const launchId = returnId(req.path);
      if (launchId) {
        requestLog(ctx().log, res)({ level: 'info', msg: 'lti picker refused', launchId });
      }
      answerPage(res, 400, AGAIN, ctx().settings.frameAncestors);
    } else if (err.type === 'entity.too.large') {
      next(new ApiError('payload_too_large', 'The request body is too large'));
    } else if (err.type === 'entity.parse.failed') {
      next(new ApiError('bad_json', 'The request body is not valid JSON'));
    } else {
      next(new ApiError('validation_failed', 'The request could not be read'));
    }
  };

function logFailedLaunch({ log }: LtiContext, req: Request, res: Response, err: unknown): void {
  const returned = returnId(req.path);
  requestLog(
    log,
    res,
  )({
    level: 'error',
    msg: 'lti launch failed',
    launchId: returned ?? launchIdOf(req),
    error: returned ? codeOf(err) : reasonOf(err),
    stack: returned ? undefined : framesOf(err),
  });
}

// A launch is opened by the learner's browser, which shows them whatever comes back.
const launchFaults =
  (ctx: () => LtiContext): ErrorRequestHandler =>
  (err: unknown, req, res, next) => {
    if (!isBrowser(req.path) || err instanceof ApiError || res.headersSent) {
      next(err);
      return;
    }
    const known =
      databaseUnavailable(err) ?? new ApiError('internal', NOT_NOW, undefined, { cause: err });
    if (known.cause !== undefined) {
      logFailedLaunch(ctx(), req, res, err);
    }
    setRetryAfter(res, known);
    answerPage(res, known.status, NOT_NOW, ctx().settings.frameAncestors);
  };

/**
 * LTI 1.3 has its own wire formats (form posts, OAuth, the grade services' media types), so,
 * like SCIM, it is served beside the JSON API: see docs/architecture/lti.md.
 */
export function mountLti(app: Express, ctx: () => LtiContext): void {
  const router = Router();
  router.use((_req, _res, next) => {
    ctx();
    next();
  });
  registerLaunchEndpoints(router, ctx);
  router.post(
    '/return/:id',
    // Fifty 1,024-character values may take six JSON bytes each before base64 encoding.
    urlencoded({ extended: false, limit: '512kb', parameterLimit: 2 }),
    (req, res) => choiceReturn(ctx(), req, res),
  );
  registerTokenEndpoint(router, ctx);
  registerGradeEndpoints(router, ctx);
  router.use(bodyFaults(ctx), launchFaults(ctx));
  app.use('/lti', router);
}
