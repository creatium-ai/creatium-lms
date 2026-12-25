import {
  type CreatiumCourseBody,
  type CreatiumCourseProblem,
  type CreatiumRemixBody,
} from '@open-lms/contracts';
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

/** What a course is made with, and priced by. */
export const ALL_STEPS = { generateNarrationAudio: true, generateVideo: true } as const;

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
  ...ALL_STEPS,
  publish: true,
  accessType: 'anyone',
});

/** What Creatium is asked for when a course starts from a lesson it has. That lesson stays as it is. */
export const remixRequest = ({ title, changes }: CreatiumRemixBody): Record<string, unknown> => ({
  name: title,
  instruction: changes,
  ...ALL_STEPS,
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

/** What is wrong with the request itself, whoever sends it and however full the account is. */
const ABOUT_THE_REQUEST = [400, 422];

/**
 * Why it cannot work however often it is sent. Undefined when it may, a little later. Creatium may
 * already be making a course that is sent again, so a key or an account that is refused by then
 * says nothing about that course.
 */
const finalProblem = (
  err: unknown,
  again: boolean,
  { fromLessonId }: CreatiumCourseRow,
): CreatiumCourseProblem | undefined => {
  const status = err instanceof CreatiumError ? err.status : undefined;
  if (status === undefined || (again && !ABOUT_THE_REQUEST.includes(status))) {
    return undefined;
  }
  return status === 404 && fromLessonId !== null ? 'lesson_gone' : FINAL[status];
};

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

const pathFor = ({ fromLessonId }: CreatiumCourseRow): string =>
  fromLessonId === null ? '/lessons' : `/lessons/${CreatiumId.parse(fromLessonId)}/remix`;

/**
 * Sends a course to Creatium. It goes under its own id, so when no answer comes it can be sent
 * again without being made, or paid for, twice.
 */
export async function sendCourse(
  db: Database,
  creatium: Creatium,
  course: CreatiumCourseRow,
  log: Log,
  again = false,
): Promise<CreatiumCourseRow> {
  const call = await creatiumCall(db, creatium, course.organisationId, SEND_MS);
  if (!call || !course.request) {
    return giveUp(db, course, 'key_missing', log);
  }
  try {
    const sent = { body: course.request, idempotencyKey: course.id };
    const { jobId } = Accepted.parse(await sendToCreatium(pathFor(course), sent, call));
    log({ level: 'info', msg: 'creatium course sent', creatiumCourseId: course.id });
    return (await creatiumTookCourse(db, course, jobId, LOOK_AGAIN_SECONDS)) ?? course;
  } catch (err) {
    const problem = finalProblem(err, again, course);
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
