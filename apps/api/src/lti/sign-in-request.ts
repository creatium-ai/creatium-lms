import { type Request, type Response } from 'express';
import { pendingChoice, findPendingLtiLaunch, type PendingLaunch } from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { isStopped } from '../addons/stopped.js';
import { type LtiContext } from './context.js';
import { paramsOf, UUID } from './http.js';
import { logHttpRedirect } from './log-lines.js';
import { mayOpenAt } from './opens-at.js';

/** Why a tool gets no signed launch. With an error it is told so at its address. */
export interface Refused {
  ok: false;
  redirectUri?: string;
  error?: string;
  state?: string;
  /** The tool was saved with this address while http was allowed. */
  isOverHttp?: true;
  /** It is an add-on that is stopped, so it is not told anything. */
  isStopped?: true;
}
type Checked = { ok: true; pending: PendingLaunch; request: lti.AuthRequest } | Refused;

async function launchNamedIn(ctx: LtiContext, params: Record<string, unknown>) {
  const { lti_message_hint: launchId } = params;
  return typeof launchId === 'string' && UUID.test(launchId)
    ? ((await findPendingLtiLaunch(ctx.db(), launchId)) ?? pendingChoice(ctx.db(), launchId))
    : undefined;
}

/** What a tool asks for when it signs a learner in, checked against the launch it names. */
export async function readSignIn(ctx: LtiContext, req: Request, res: Response): Promise<Checked> {
  const params = paramsOf(req);
  const pending = await launchNamedIn(ctx, params);
  if (!pending) {
    return { ok: false };
  }
  if (await isStopped(ctx, pending.toolId, 'sign_in', { opensAt: pending.opensAt })) {
    return { ok: false, isStopped: true };
  }
  const read = lti.readAuthRequest(params, pending);
  const answerTo = read.ok ? read.request.redirectUri : read.redirectUri;
  if (answerTo !== undefined && !mayOpenAt(() => ctx)(answerTo)) {
    logHttpRedirect(ctx, res, pending);
    return { ok: false, isOverHttp: true };
  }
  if (!read.ok) {
    ctx.log({ level: 'info', msg: 'lti sign-in request refused', reason: read.reason });
    return { ok: false, redirectUri: read.redirectUri, error: read.error, state: read.state };
  }
  const { redirectUri, state } = read.request;
  if (read.request.loginHint !== pending.subject) {
    return { ok: false, redirectUri, state, error: 'invalid_request' };
  }
  return { ok: true, pending, request: read.request };
}
