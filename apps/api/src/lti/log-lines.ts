import { type Request, type Response } from 'express';
import {
  type AuthenticatedLaunch,
  type PendingLaunch,
  type ScoreRecordResult,
  type StartedLaunch,
  type ToolAccess,
} from '@open-lms/db';
import { requestLog } from '../http/request-context.js';
import { type LtiContext } from './context.js';
import { UUID } from './http.js';
import { mayOpenAt } from './opens-at.js';

const LAUNCH_REFUSED = 'lti launch refused';
const lessonOf = (itemId: string | null) => (itemId === null ? {} : { itemId });

/** One line for each learner a tool was told of. Ids only, never what the tool may learn. */
export function logLaunched(ctx: LtiContext, res: Response, launch: AuthenticatedLaunch): void {
  const { launchId, organisationId, userId, courseId, itemId, attemptId, toolId } = launch;
  const ids = {
    organisationId,
    userId,
    courseId,
    ...lessonOf(itemId),
    attemptId,
    toolId,
    launchId,
  };
  requestLog(ctx.log, res)({ level: 'info', msg: 'lti tool launched', ...ids });
}

/** A lesson or a whole course from when tools could be opened over http, which this install no longer allows. */
export function logOverHttp(ctx: LtiContext, res: Response, launch: StartedLaunch): void {
  const { organisationId, courseId, itemId, toolId, launchId } = launch;
  const ids = { organisationId, courseId, ...lessonOf(itemId), toolId, launchId };
  const line = { level: 'info', msg: LAUNCH_REFUSED, reason: 'http_address' } as const;
  requestLog(ctx.log, res)({ ...line, ...ids });
}

/** The tool asked for its signed launch at an http address, which this install no longer allows. */
export function logHttpRedirect(ctx: LtiContext, res: Response, { launchId }: PendingLaunch): void {
  const line = { level: 'info', msg: LAUNCH_REFUSED, reason: 'http_redirect' } as const;
  requestLog(ctx.log, res)({ ...line, launchId });
}

const REFUSED = 'lti score refused';

/** Why a score was not taken, before anything was looked up. */
export type ScoreFault =
  | 'invalid_token'
  | 'insufficient_scope'
  | 'wrong_media_type'
  | 'not_a_score'
  | 'in_the_future'
  | 'no_line_item';

// What the tool sent is anyone's text until it has matched: only an id is repeated.
const idsOf = (req: Request, access: ToolAccess | undefined) => {
  const { lineItemId } = req.params;
  return {
    ...(access && { toolId: access.toolId, organisationId: access.organisationId }),
    ...(typeof lineItemId === 'string' && UUID.test(lineItemId) && { lineItemId }),
  };
};

const accessOf = (res: Response) => res.locals.ltiAccess as ToolAccess | undefined;

export function logScoreRefused(
  ctx: LtiContext,
  req: Request,
  res: Response,
  reason: ScoreFault,
): void {
  const ids = idsOf(req, accessOf(res));
  requestLog(ctx.log, res)({ level: 'info', msg: REFUSED, reason, ...ids });
}

const RESULT_LINE: Record<ScoreRecordResult, { msg: string; reason?: ScoreRecordResult }> = {
  recorded: { msg: 'lti score taken' },
  stale: { msg: 'lti score ignored', reason: 'stale' },
  no_line_item: { msg: REFUSED, reason: 'no_line_item' },
  unknown_person: { msg: REFUSED, reason: 'unknown_person' },
  not_enrolled: { msg: REFUSED, reason: 'not_enrolled' },
};
// These name nobody the LMS knows, so what the tool called them stays out of the log.
const NOBODY = new Set<ScoreRecordResult>(['no_line_item', 'unknown_person']);

/** What came of a score that was read; `subject` is the id the LMS gave the tool for the person. */
export function logScoreResult(
  ctx: LtiContext,
  req: Request,
  res: Response,
  { result, subject }: { result: ScoreRecordResult; subject: string },
): void {
  const ids = { ...idsOf(req, accessOf(res)), ...(!NOBODY.has(result) && { subject }) };
  requestLog(ctx.log, res)({ level: 'info', ...RESULT_LINE[result], ...ids });
}

type Started =
  StartedLaunch | Pick<StartedLaunch, 'organisationId' | 'toolId' | 'launchId' | 'targetLinkUri'>;

/** An administrator may have disabled HTTP since the launch was prepared. */
export function refusedAddress(
  ctx: LtiContext,
  res: Response,
  launch: Started,
  loginUrl: string,
): boolean {
  const allowed = mayOpenAt(() => ctx);
  const { organisationId, toolId, launchId, targetLinkUri } = launch;
  const refused = (reason: 'http_login' | 'http_address') =>
    requestLog(
      ctx.log,
      res,
    )({ level: 'info', msg: LAUNCH_REFUSED, reason, organisationId, toolId, launchId });
  if (!allowed(loginUrl)) {
    refused('http_login');
    return true;
  }
  if (targetLinkUri && !allowed(targetLinkUri)) {
    if ('courseId' in launch) {
      logOverHttp(ctx, res, launch);
    } else {
      refused('http_address');
    }
    return true;
  }
  return false;
}
