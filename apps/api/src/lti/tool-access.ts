import { type NextFunction, type Request, type Response } from 'express';
import { findLtiAccess, type ToolAccess } from '@open-lms/db';
import { type LtiContext } from './context.js';
import { bearerOf, hashOf } from './http.js';

export const accessOf = (res: Response): ToolAccess => res.locals.ltiAccess as ToolAccess;

function refuseToken(res: Response, status: number, error: string): void {
  res.status(status).set('WWW-Authenticate', `Bearer error="${error}"`).json({ error });
}

type OnRefused = (req: Request, res: Response, why: 'invalid_token' | 'insufficient_scope') => void;

/** Every request of a tool's service carries a token from `/lti/token` with the scope it needs. */
export const requireScope =
  (ctx: () => LtiContext, scopes: readonly string[], onRefused?: OnRefused) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = bearerOf(req);
    const access = token && (await findLtiAccess(ctx().db(), hashOf(token)));
    if (!access) {
      onRefused?.(req, res, 'invalid_token');
      refuseToken(res, 401, 'invalid_token');
      return;
    }
    res.locals.ltiAccess = access;
    if (!scopes.some((scope) => access.scopes.includes(scope))) {
      onRefused?.(req, res, 'insufficient_scope');
      refuseToken(res, 403, 'insufficient_scope');
      return;
    }
    next();
  };
