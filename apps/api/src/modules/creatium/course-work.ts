import { type CreatiumCourseProblem } from '@open-lms/contracts';
import {
  claimCreatiumCourse,
  creatiumCourseActor,
  creatiumMadeLesson,
  draftForCreatiumCourse,
  fillCreatiumDraft,
  lastDeletionOf,
  lookAgainAtCreatiumCourse,
  requireNoMoveFinishing,
  requireOpenCompany,
  type CreatiumCourseRow,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { ApiError, reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { takeIn } from '../../routes/package-import.js';
import { CREATIUM_LESSON } from '../../routes/scorm-packages.js';
import { type ObjectStore } from '../../storage/object-store.js';
import { CreatiumError, fetchFromCreatium, readCreatium, type CreatiumCall } from './call.js';
import {
  creatiumCall,
  CreatiumId,
  giveUp,
  LOOK_AGAIN_SECONDS,
  NO_KEY,
  sendCourse,
} from './courses.js';
import { type Creatium } from './settings.js';
import { stillAllowed } from './still-allowed.js';

const LOOK_EVERY_MS = 15_000;
/** So that one slow download does not keep every other company waiting. */
const AT_ONCE = 3;
const READ_MS = 15_000;
// Ends well before the lease does, so two servers never bring in the same course.
const FETCH_MS = 10 * 60_000;
const RETRY_SECONDS = 120;
const HOUR_MS = 3_600_000;
const MOST_MS = 11 * HOUR_MS;
/** Creatium knows a request for an hour after it is done. Sent again later, it would be made twice. */
const SEND_AGAIN_MS = HOUR_MS;

export interface CourseWork {
  creatium: Creatium;
  /** Where packages are kept. */
  store: ObjectStore;
  /** This server lets assistants make changes, where a person and their company agree. */
  assistantsWrite: boolean;
  log: Log;
}

const Job = z.discriminatedUnion('status', [
  z.object({ status: z.enum(['queued', 'running']) }),
  // Why is a help and not needed: without it, or with one that is new here, it still failed.
  z.object({
    status: z.literal('failed'),
    error: z.object({ code: z.string() }).nullish().catch(undefined),
  }),
  z.object({ status: z.literal('succeeded'), result: z.object({ lessonId: CreatiumId }) }),
]);

const REFUSED_HERE: Partial<Record<string, CreatiumCourseProblem>> = {
  package_refused: 'package_refused',
  payload_too_large: 'package_refused',
  company_storage_limit: 'no_room',
};

/** A step says why it stopped for good; whatever else goes wrong is tried again. */
class Stopped extends Error {
  constructor(readonly problem: CreatiumCourseProblem) {
    super(problem);
  }
}

const isStatus = (err: unknown, ...statuses: number[]): boolean =>
  err instanceof CreatiumError && err.status !== undefined && statuses.includes(err.status);

/** The finished lesson's id, or undefined while Creatium is still at work. */
async function madeLesson(jobId: string, call: CreatiumCall): Promise<string | undefined> {
  const answer = await readCreatium(`/jobs/${jobId}`, call).catch((err: unknown) => {
    throw isStatus(err, 404) ? new Stopped('lost') : err;
  });
  const job = Job.parse(answer);
  if (job.status === 'failed') {
    const applied = job.error?.code !== 'remix_not_applied';
    throw new Stopped(applied ? 'not_made' : 'remix_not_applied');
  }
  return job.status === 'succeeded' ? job.result.lessonId : undefined;
}

async function bringIn(
  db: Database,
  course: CreatiumCourseRow,
  lessonId: string,
  { store, log }: CourseWork,
  call: CreatiumCall,
): Promise<void> {
  const title = new URLSearchParams({ title: course.title });
  const path = `/delivery/scorm/lesson/${lessonId}?${title}`;
  const body = await fetchFromCreatium(path, { ...call, timeoutMs: FETCH_MS }).catch(
    (err: unknown) => {
      throw isStatus(err, 404, 409) ? new Stopped('not_made') : err;
    },
  );
  const courseId = await draftForCreatiumCourse(db, course);
  if (courseId === undefined) {
    return;
  }
  const { organisationId } = course;
  const deletionSeen = await lastDeletionOf(db, { organisationId, courseId });
  const target = { courseId, deletionSeen, store, log, actor: creatiumCourseActor(course) };
  const lesson: typeof CREATIUM_LESSON = {
    ...CREATIUM_LESSON,
    // In the transaction it is given, so the course is only ready once its files are kept.
    add: (keeping, actor, stored, launch) =>
      fillCreatiumDraft(keeping, course, courseId, (tx) =>
        CREATIUM_LESSON.add(tx, actor, stored, launch),
      ),
  };
  try {
    await takeIn(lesson, db, target, body);
  } catch (err) {
    const problem = err instanceof ApiError ? REFUSED_HERE[err.code] : undefined;
    throw problem ? new Stopped(problem) : err;
  }
  log({ level: 'info', msg: 'creatium course ready', creatiumCourseId: course.id, courseId });
}

async function step(db: Database, course: CreatiumCourseRow, work: CourseWork): Promise<void> {
  if (Date.now() - course.createdAt.getTime() > (course.jobId ? MOST_MS : SEND_AGAIN_MS)) {
    throw new Stopped('timed_out');
  }
  if (!course.jobId) {
    // Asked a while ago, and Creatium may not have heard of it: sending it can still spend tokens.
    if (!(await stillAllowed(db, course, work.assistantsWrite))) {
      throw new Stopped('not_allowed');
    }
    await sendCourse(db, work.creatium, course, work.log);
    return;
  }
  const call = await creatiumCall(db, work.creatium, course.organisationId, READ_MS);
  if (!call) {
    // Removed, or sealed again by a server that knows a newer install key. Either can come back.
    throw new Error(NO_KEY);
  }
  const lessonId = course.lessonId ?? (await madeLesson(course.jobId, call));
  if (!lessonId) {
    await lookAgainAtCreatiumCourse(db, course, LOOK_AGAIN_SECONDS);
    return;
  }
  await creatiumMadeLesson(db, course, lessonId);
  await requireOpenCompany(db, course.organisationId);
  await requireNoMoveFinishing(db, course.organisationId);
  await bringIn(db, course, lessonId, work, call);
}

async function workOn(db: Database, course: CreatiumCourseRow, work: CourseWork): Promise<void> {
  try {
    await step(db, course, work);
  } catch (err) {
    if (err instanceof Stopped) {
      await giveUp(db, course, err.problem, work.log);
      return;
    }
    const about = { creatiumCourseId: course.id, reason: reasonOf(err) };
    work.log({ level: 'warn', msg: 'creatium course tried again later', ...about });
    await lookAgainAtCreatiumCourse(db, course, RETRY_SECONDS);
  }
}

/** Sends, follows and brings in every course that is due, one after the other, until stopped. */
export async function workOnCreatiumCourses(
  db: Database,
  work: CourseWork,
  isStopped = () => false,
): Promise<void> {
  while (!isStopped()) {
    const course = await claimCreatiumCourse(db);
    if (!course) {
      return;
    }
    await workOn(db, course, work);
  }
}

/**
 * Looks for courses that are due, a few side by side. A lane that is free looks again without
 * waiting for the others. Any number of servers may run it at once. Stopping it starts no other
 * course, and waits for those in hand.
 */
export function startCreatiumCourses(
  db: Database,
  work: CourseWork,
  everyMs = LOOK_EVERY_MS,
): () => Promise<void> {
  const lanes = new Set<Promise<void>>();
  let stopped = false;
  const look = () => {
    while (lanes.size < AT_ONCE) {
      const lane = workOnCreatiumCourses(db, work, () => stopped)
        .catch((err: unknown) => {
          const msg = 'creatium courses could not be looked at';
          work.log({ level: 'error', msg, reason: reasonOf(err) });
        })
        .finally(() => lanes.delete(lane));
      lanes.add(lane);
    }
  };
  const timer = setInterval(look, everyMs);
  timer.unref();
  return async () => {
    clearInterval(timer);
    stopped = true;
    await Promise.all(lanes);
  };
}
