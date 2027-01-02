import {
  findGradedCourse,
  scoreArrived,
  scoreFailed,
  takeLtiScores,
  wholeOrganisation,
  type Database,
  type ScoreToSend,
} from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { z } from 'zod';
import { codeOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';
import { withGrades } from '../progress/course-grades.js';
import { ltiContext, type LtiContext, type LtiOptions } from './context.js';
import { openKey } from './platform-keys.js';
import { resealSharedKeys } from './shared-keys.js';
import { cappedFetch, TIMEOUT_MS } from './tool-keys.js';

const EVERY_MS = 60_000;
/** Only what may stand in a header. */
const TokenAnswer = z.object({ access_token: z.string().regex(/^[\x21-\x7e]{1,8192}$/) });

/** An answer that is not the one hoped for. The log gets its status and no address. */
class NotTaken extends Error {
  readonly code: string;
  constructor(what: 'token' | 'score', status: number) {
    super(`The other LMS answered ${status}`);
    this.code = `${what}_${status}`;
  }
}

/** The grade out of 100, or null for a course that has none: then only "finished" is sent. */
async function percentOf(db: Database, item: ScoreToSend): Promise<number | null> {
  const { organisationId, courseId, enrolmentId } = item;
  const course = await findGradedCourse(db, wholeOrganisation(organisationId), courseId);
  if (!course?.enabled) {
    return null;
  }
  const [{ grade }] = await withGrades(db, organisationId, course, [{ enrolmentId }]);
  return grade.status === 'graded' ? Math.round(grade.score * 10_000) / 100 : null;
}

const post = (body: string, type: string, token?: string): RequestInit => ({
  method: 'POST',
  headers: {
    accept: 'application/json',
    'content-type': type,
    ...(token && { authorization: `Bearer ${token}` }),
  },
  body,
  // Followed, a redirect would take the token or the score to an address nobody checked.
  redirect: 'manual',
  signal: AbortSignal.timeout(TIMEOUT_MS),
});

async function tokenFor({ settings, toolFetch }: LtiContext, item: ScoreToSend): Promise<string> {
  const { clientId, tokenUrl } = item;
  const key = await openKey(item, settings.keyEncryptionKeys);
  const form = await lti.scoreTokenForm({ ...key, clientId, tokenUrl, now: new Date() });
  const answer = await cappedFetch(toolFetch)(
    tokenUrl,
    post(form, 'application/x-www-form-urlencoded'),
  );
  if (answer.status !== 200) {
    throw new NotTaken('token', answer.status);
  }
  return TokenAnswer.parse(await answer.json()).access_token;
}

async function send(context: LtiContext, item: ScoreToSend): Promise<void> {
  const percent = await percentOf(context.db(), item);
  const score = lti.finishedScore(item.subject, percent, new Date());
  const token = await tokenFor(context, item);
  const { ok, status, body } = await context.toolFetch(
    lti.scoresUrl(item.lineItem),
    post(JSON.stringify(score), lti.MEDIA_TYPES.score, token),
  );
  await body?.cancel();
  if (!ok) {
    throw new NotTaken('score', status);
  }
}

/** Sends what is due, one after another. One LMS that does not answer only makes the others wait. */
export async function sendScores(context: LtiContext) {
  const db = context.db();
  await resealSharedKeys(context);
  const counts = { succeeded: 0, failed: 0 };
  for (const item of await takeLtiScores(db)) {
    try {
      await send(context, item);
      await scoreArrived(db, item);
      counts.succeeded += 1;
    } catch (error) {
      await scoreFailed(db, item);
      counts.failed += 1;
      const about = { personId: item.id, reason: codeOf(error) };
      context.log({ level: 'warn', msg: 'score did not reach the other LMS', ...about });
    }
  }
  return counts;
}

/** Looks each minute. Safe on several API servers at once. */
export function startLtiScores(db: Database, log: Log, options: LtiOptions) {
  const context = ltiContext(() => db, options, log)();
  const work = () => sendScores(context);
  return jobSchedule({ db, name: 'scores-to-other-lms', log, work, everyMs: EVERY_MS });
}
