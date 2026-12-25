import { type CreatiumCourseBody, type CreatiumCourseProblem } from '@open-lms/contracts';
import {
  creatiumTookCourse,
  failCreatiumCourse,
  lookAgainAtCreatiumCourse,
  type CreatiumCourseRow,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { type Log } from '../../http/request-context.js';
import { CreatiumError, sendToCreatium, type CreatiumCall } from './call.js';
import { creatiumKeyOf, type Creatium } from './settings.js';

/** How long until Creatium is asked again how a course is coming along. */
export const LOOK_AGAIN_SECONDS = 30;
const SEND_MS = 30_000;

/**
 * What Creatium is asked for. A package can only be made of a published lesson, and publishing
 * needs its video, which needs its narration.
 */
export const creatiumRequest = (body: CreatiumCourseBody): Record<string, unknown> => ({
  topic: body.topic,
  name: body.title,
  themeId: body.themeId,
  slideCount: body.slideCount,
  ...(body.presenterId && { presenterId: body.presenterId }),
  ...(body.audience && { audienceLevel: body.audience }),
  ...(body.objective && { learningObjective: body.objective }),
  ...(body.language && { language: body.language }),
  ...(body.sourceText && { sourceText: body.sourceText }),
  generateNarrationAudio: true,
  generateVideo: true,
  publish: true,
  accessType: 'anyone',
});

/** An id of Creatium's goes into an address, so only what looks like one is taken. */
export const CreatiumId = z.string().regex(/^[\w-]{1,100}$/);
const Accepted = z.object({ jobId: CreatiumId });

const FINAL: Readonly<Record<number, CreatiumCourseProblem>> = {
  400: 'not_accepted',
  401: 'key_refused',
  402: 'out_of_tokens',
  403: 'no_access',
  404: 'not_accepted',
  409: 'not_accepted',
  422: 'not_accepted',
};

/** Why it cannot work however often it is tried. Undefined when it may, a little later. */
export const finalProblem = (err: unknown): CreatiumCourseProblem | undefined =>
  err instanceof CreatiumError && err.status !== undefined ? FINAL[err.status] : undefined;

export async function creatiumCall(
  db: Database,
  creatium: Creatium,
  organisationId: string,
  timeoutMs: number,
): Promise<CreatiumCall | undefined> {
  const key = await creatiumKeyOf(db, creatium, organisationId);
  const { address, fetch } = creatium;
  return key === undefined ? undefined : { address, key, timeoutMs, fetch };
}

export async function giveUp(
  db: Database,
  course: CreatiumCourseRow,
  problem: CreatiumCourseProblem,
  log: Log,
): Promise<CreatiumCourseRow> {
  const failed = await failCreatiumCourse(db, course, problem);
  log({ level: 'warn', msg: 'creatium course failed', creatiumCourseId: course.id, problem });
  return failed ?? course;
}

/**
 * Sends a course to Creatium. It goes under its own id, so when no answer comes it can be sent
 * again without being made, or paid for, twice.
 */
export async function sendCourse(
  db: Database,
  creatium: Creatium,
  course: CreatiumCourseRow,
  log: Log,
): Promise<CreatiumCourseRow> {
  const call = await creatiumCall(db, creatium, course.organisationId, SEND_MS);
  if (!call || !course.request) {
    return giveUp(db, course, 'key_missing', log);
  }
  try {
    const sent = { body: course.request, idempotencyKey: course.id };
    const { jobId } = Accepted.parse(await sendToCreatium('/lessons', sent, call));
    log({ level: 'info', msg: 'creatium course sent', creatiumCourseId: course.id });
    return (await creatiumTookCourse(db, course, jobId, LOOK_AGAIN_SECONDS)) ?? course;
  } catch (err) {
    const problem = finalProblem(err);
    if (problem) {
      return giveUp(db, course, problem, log);
    }
    if (!(err instanceof CreatiumError || err instanceof z.ZodError)) {
      throw err;
    }
    log({ level: 'warn', msg: 'creatium course not sent yet', creatiumCourseId: course.id });
    return (await lookAgainAtCreatiumCourse(db, course, LOOK_AGAIN_SECONDS)) ?? course;
  }
}
