import { urlencoded, Router, type ErrorRequestHandler, type Express } from 'express';
import { ApiError, framesOf, reasonOf } from '../errors.js';
import { requestLog } from '../http/request-context.js';
import { type LtiContext } from './context.js';
import { registerGradeEndpoints } from './ags-endpoints.js';
import { AGAIN, NOT_NOW, registerLaunchEndpoints } from './launch-endpoints.js';
import { answerOAuthError, answerPage, isBodyFault, launchIdOf } from './http.js';
import { choiceReturn } from './choice-return.js';

import { registerTokenEndpoint } from './token-endpoint.js';

const BROWSER_PATHS = new Set(['/start', '/auth']);

// A body that cannot be read is the sender's fault, answered in the format it was talking in.
const bodyFaults =
  (ctx: () => LtiContext): ErrorRequestHandler =>
  (err: unknown, req, res, next) => {
    if (!isBodyFault(err)) {
      next(err);
    } else if (req.path === '/token') {
      answerOAuthError(res, 400, 'invalid_request', 'The request body could not be read');
    } else if (BROWSER_PATHS.has(req.path)) {
      answerPage(res, 400, AGAIN, ctx().settings.frameAncestors);
    } else if (err.type === 'entity.too.large') {
      next(new ApiError('payload_too_large', 'The request body is too large'));
    } else if (err.type === 'entity.parse.failed') {
      next(new ApiError('bad_json', 'The request body is not valid JSON'));
    } else {
      next(new ApiError('validation_failed', 'The request could not be read'));
    }
  };

// A launch is opened by the learner's browser, which shows them whatever comes back.
const launchFaults =
  (ctx: () => LtiContext): ErrorRequestHandler =>
  (err: unknown, req, res, next) => {
    if (!BROWSER_PATHS.has(req.path) || err instanceof ApiError || res.headersSent) {
      next(err);
      return;
    }
    const { log, settings } = ctx();
    requestLog(
      log,
      res,
    )({
      level: 'error',
      msg: 'lti launch failed',
      launchId: launchIdOf(req),
      error: reasonOf(err),
      stack: framesOf(err),
    });
    answerPage(res, 500, NOT_NOW, settings.frameAncestors);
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
    urlencoded({ extended: false, limit: '128kb', parameterLimit: 2 }),
    (req, res) => choiceReturn(ctx(), req, res),
  );
  registerTokenEndpoint(router, ctx);
  registerGradeEndpoints(router, ctx);
  router.use(bodyFaults(ctx), launchFaults(ctx));
  app.use('/lti', router);
}
