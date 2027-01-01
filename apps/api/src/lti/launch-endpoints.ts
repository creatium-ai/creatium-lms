import { type Request, type Response, type Router } from 'express';
import {
  startChoice,
  findLtiTool,
  LAUNCH_LIFETIME_SECONDS,
  spendLtiAuth,
  spendLtiStart,
  type AuthenticatedLaunch,
  type StartedLaunch,
} from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { isStopped } from '../addons/stopped.js';
import { choiceToken } from './choice-return.js';
import { launchFor } from './claims.js';
import { logLaunched, refusedAddress } from './log-lines.js';
import { rosterAddress } from './roster-endpoint.js';
import { readSignIn, type Refused } from './sign-in-request.js';
import {
  answerPage,
  bindCookieOf,
  bindCookiePath,
  hashOf,
  newSecret,
  paramsOf,
  readForm,
  setBindCookie,
  UUID,
} from './http.js';
import { type LtiContext } from './context.js';

export const AGAIN = 'This launch has ended. Go back to the LMS and open the course again.';
export const NOT_NOW =
  'This could not be opened because of a problem with the LMS. Close this page and try again later. If it happens again, tell your administrator.';

export const STOPPED =
  'This tool is stopped for now. Close this page. If you need it, tell your administrator.';

const page = (ctx: LtiContext, res: Response, status: number) =>
  answerPage(res, status, AGAIN, ctx.settings.frameAncestors);

// A start posted by another site would sign its visitor in to the tool as this launch's learner.
function postedByTheLms(ctx: LtiContext, req: Request): boolean {
  const origin = req.get('Origin');
  if (origin === undefined) {
    return req.get('Sec-Fetch-Site') !== 'cross-site';
  }
  const { publicUrl, frameAncestors } = ctx.settings;
  return origin === new URL(publicUrl).origin || frameAncestors.includes(origin);
}

function startOf(req: Request): { launch: string; key: string } | undefined {
  const { launch, key } = paramsOf(req);
  return typeof launch === 'string' && UUID.test(launch) && typeof key === 'string'
    ? { launch, key }
    : undefined;
}

type Tool = NonNullable<Awaited<ReturnType<typeof findLtiTool>>>;

const loginOf = (
  ctx: LtiContext,
  tool: Tool,
  started: Pick<StartedLaunch, 'launchId' | 'subject'> & { targetLinkUri: string },
) =>
  lti.loginInitiationUrl({
    loginUrl: tool.loginUrl,
    issuer: ctx.settings.publicUrl,
    loginHint: started.subject,
    targetLinkUri: started.targetLinkUri,
    messageHint: started.launchId,
    clientId: tool.clientId,
    deploymentId: tool.deploymentId,
  });

/** The learner's browser posts the launch here; a GET could be sent by any page or prefetcher. */
async function start(ctx: LtiContext, req: Request, res: Response): Promise<void> {
  if (!postedByTheLms(ctx, req)) {
    page(ctx, res, 403);
    return;
  }
  const given = startOf(req);
  if (!given) {
    page(ctx, res, 400);
    return;
  }
  const { launch, key } = given;
  const bind = newSecret();
  const db = ctx.db();
  const args = [db, launch, hashOf(key), hashOf(bind)] as const;
  const started = (await spendLtiStart(...args)) ?? (await startChoice(...args));
  if (!started?.targetLinkUri) {
    return page(ctx, res, 400);
  }
  const tool = await findLtiTool(db, started.organisationId, started.toolId);
  if (!tool) {
    page(ctx, res, 400);
    return;
  }
  if (await isStopped(ctx, tool.id, 'launch', { opensAt: started.targetLinkUri })) {
    return answerPage(res, 409, STOPPED, ctx.settings.frameAncestors);
  }
  if (refusedAddress(ctx, res, started, tool.loginUrl)) {
    return answerPage(res, 409, NOT_NOW, ctx.settings.frameAncestors);
  }
  setBindCookie(res, {
    launchId: started.launchId,
    value: bind,
    maxAgeSeconds: LAUNCH_LIFETIME_SECONDS,
    path: bindCookiePath(ctx.settings.publicUrl),
  });
  const login = loginOf(ctx, tool, { ...started, targetLinkUri: started.targetLinkUri });
  res.status(303).set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
  res.location(login).end();
}

async function postPage(
  ctx: LtiContext,
  res: Response,
  action: string,
  fields: Record<string, string>,
) {
  const page = await lti.formPostPage({
    action,
    fields,
    frameAncestors: ctx.settings.frameAncestors,
  });
  res.status(200).set(page.headers).set('Content-Security-Policy', page.contentSecurityPolicy);
  res.type('html').send(page.html);
}

// The tool's state goes back as it came, and is left out when it sent none.
const withState = (fields: Record<string, string>, state: string | undefined) =>
  state === undefined ? fields : { ...fields, state };

async function signedLaunch(ctx: LtiContext, spent: AuthenticatedLaunch, nonce: string) {
  const { publicUrl } = ctx.settings;
  const launch = launchFor(
    spent,
    nonce,
    {
      issuer: publicUrl,
      roster: rosterAddress(publicUrl, spent.courseId),
      lineItems: `${publicUrl}/lti/contexts/${spent.courseId}/line-items`,
      lineItem: `${publicUrl}/lti/line-items/${spent.lineItemId}`,
    },
    ctx.installMode,
  );
  const key = await ctx.keys.signingKey();
  return lti.signIdToken(lti.resourceLinkClaims(launch, new Date()), key.privateKey, key.kid);
}

async function refuse(ctx: LtiContext, res: Response, refused: Refused): Promise<void> {
  const { redirectUri, error, state } = refused;
  if (refused.isStopped) {
    answerPage(res, 409, STOPPED, ctx.settings.frameAncestors);
  } else if (refused.isOverHttp) {
    answerPage(res, 409, NOT_NOW, ctx.settings.frameAncestors);
  } else if (redirectUri && error) {
    await postPage(ctx, res, redirectUri, withState({ error }, state));
  } else {
    page(ctx, res, 400);
  }
}

async function tokenFor(
  ctx: LtiContext,
  res: Response,
  pending: { choice?: boolean; launchId: string },
  bind: string,
  request: lti.AuthRequest,
) {
  const { launchId, choice } = pending;
  const { redirectUri, nonce } = request;
  if (choice) {
    return choiceToken(ctx, res, { launchId, bind, redirectUri, nonce });
  }
  const spent = await spendLtiAuth(ctx.db(), launchId, bind, redirectUri);
  if (!spent) {
    return undefined;
  }
  const token = await signedLaunch(ctx, spent, nonce);
  logLaunched(ctx, res, spent);
  return token;
}

/** The tool's sign-in request: answered with the signed launch, posted back by the browser. */
async function authenticate(ctx: LtiContext, req: Request, res: Response): Promise<void> {
  const checked = await readSignIn(ctx, req, res);
  if (!checked.ok) {
    await refuse(ctx, res, checked);
    return;
  }
  const { launchId } = checked.pending;
  const bind = bindCookieOf(req, launchId);
  const { redirectUri } = checked.request;
  const idToken =
    bind && (await tokenFor(ctx, res, checked.pending, hashOf(bind), checked.request));
  if (!idToken) {
    page(ctx, res, 403);
    return;
  }
  setBindCookie(res, {
    launchId,
    value: '',
    maxAgeSeconds: 0,
    path: bindCookiePath(ctx.settings.publicUrl),
  });

  const fields = withState({ id_token: idToken }, checked.request.state);
  await postPage(ctx, res, redirectUri, fields);
}

export function registerLaunchEndpoints(router: Router, ctx: () => LtiContext): void {
  router.get('/jwks', async (_req, res) => {
    res.set('Cache-Control', 'public, max-age=300').json(await ctx().keys.keySet());
  });
  router.post('/start', readForm, (req, res) => start(ctx(), req, res));
  router.get('/auth', (req, res) => authenticate(ctx(), req, res));
  router.post('/auth', readForm, (req, res) => authenticate(ctx(), req, res));
}
