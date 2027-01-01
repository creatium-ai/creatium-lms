import { createHash } from 'node:crypto';
import { type Request, type Response } from 'express';
import { errors, type JWTVerifyGetKey } from 'jose';
import { isStopped } from '../addons/stopped.js';
import { codeOf } from '../errors.js';
import { ContentUrl } from '@open-lms/contracts';
import { type ChoiceLaunch, authenticateChoice, finishChoice, readChoice } from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { requestLog } from '../http/request-context.js';
import { peoplePolicy } from '../people/policy.js';
import { personFor } from './claims.js';
import { type LtiContext } from './context.js';
import { paramsOf, UUID, answerPage } from './http.js';
import { mayOpenAt } from './opens-at.js';

const { mayAct } = peoplePolicy('courses.manage');

export async function choiceToken(
  ctx: LtiContext,
  res: Response,
  auth: { launchId: string; bind: string; redirectUri: string; nonce: string },
) {
  const { launchId, bind, redirectUri, nonce } = auth;
  const spent = await authenticateChoice(ctx.db(), launchId, bind, redirectUri, mayAct);
  if (!spent) {
    return undefined;
  }
  const { organisationId, userId, toolId } = spent;
  const claims = requestClaims(ctx, spent, nonce);
  const key = await ctx.keys.signingKey();
  const token = await lti.signIdToken(claims, key.privateKey, key.kid);
  requestLog(
    ctx.log,
    res,
  )({ level: 'info', msg: 'lti picker opened', organisationId, userId, toolId, launchId });
  return token;
}

// Only a failure reading the key set is a service error. A bad JWT is a normal refusal.
function pickerKeys(ctx: LtiContext, tool: Parameters<LtiContext['toolKeys']>[0]): JWTVerifyGetKey {
  return async (header, token) => {
    try {
      return await ctx.toolKeys(tool)(header, token);
    } catch (error) {
      if (!(
        error instanceof errors.JWKSNoMatchingKey ||
        error instanceof errors.JWKSMultipleMatchingKeys
      )) {
        ctx.log({
          level: 'error',
          msg: 'lti tool keys unavailable',
          toolId: tool.id,
          reason: codeOf(error),
        });
      }
      throw error;
    }
  };
}

async function accept(ctx: LtiContext, launchId: string, jwt: string) {
  const seen = await readChoice(ctx.db(), launchId);
  if (!seen || (await isStopped(ctx, seen.tool.id, 'choice'))) {
    return false;
  }
  const { tool, choice } = seen;
  const expected = { ...tool, data: choice.data, issuer: ctx.settings.publicUrl };
  const result = await lti
    .verifyChoice(jwt, expected, pickerKeys(ctx, tool), new Date())
    .catch(() => undefined);
  if (!result) {
    return false;
  }
  if (result.outcome === 'chosen') {
    const url = ContentUrl.safeParse(result.url);
    if (!url.success || !mayOpenAt(() => ctx)(url.data)) {
      return false;
    }
    if (await isStopped(ctx, tool.id, 'choice', { opensAt: url.data })) {
      return false;
    }
    result.url = url.data;
  }
  return finishChoice(ctx.db(), seen, result, mayAct);
}

const CLOSE = 'window.close();';
const hash = createHash('sha256').update(CLOSE).digest('base64');

// The cookie was spent at /auth. Only the author can read what the signed response leaves here.
export async function choiceReturn(ctx: LtiContext, req: Request, res: Response) {
  const id = req.params.id;
  const launchId = typeof id === 'string' && UUID.test(id) ? id : undefined;
  const { JWT } = paramsOf(req);
  const ok = launchId && typeof JWT === 'string' && (await accept(ctx, launchId, JWT));
  const msg = ok ? 'lti picker returned' : 'lti picker refused';
  requestLog(ctx.log, res)({ level: 'info', msg, launchId });
  res.set('Referrer-Policy', 'no-referrer');
  if (!ok) {
    answerPage(
      res,
      400,
      'The LMS could not verify this choice. Close this window and try again.',
      [],
    );
    return;
  }
  res
    .set('Cache-Control', 'no-store')
    .set(
      'Content-Security-Policy',
      `default-src 'none'; script-src 'sha256-${hash}'; base-uri 'none'; frame-ancestors 'none'`,
    )
    .type('html')
    .send(
      `<!doctype html><html lang="en"><meta charset="utf-8"><title>Return to the LMS</title><p>You can close this window.</p><script>${CLOSE}</script></html>`,
    );
}

function requestClaims(ctx: LtiContext, spent: ChoiceLaunch, nonce: string) {
  const { launchId, clientId, deploymentId, subject, data, targetLinkUri, custom } = spent;
  const issuer = ctx.settings.publicUrl;
  const roles =
    ctx.installMode === 'connected' && spent.allowedFields.includes('roles')
      ? [lti.INSTRUCTOR_ROLE]
      : [];
  return lti.deepLinkClaims(
    {
      clientId,
      deploymentId,
      subject,
      data,
      targetLinkUri,
      custom,
      issuer,
      nonce,
      jti: crypto.randomUUID(),
      roles,
      person: personFor(spent, ctx.installMode),
      returnUrl: `${issuer}/lti/return/${launchId}`,
    },
    new Date(),
  );
}
