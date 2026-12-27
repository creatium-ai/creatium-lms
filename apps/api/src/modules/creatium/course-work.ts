import { type CreatiumCourseProblem } from '@open-lms/contracts';
import {
  claimCreatiumCourse,
  creatiumCourseActor,
  creatiumKeySummary,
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
import { SCORM_UPLOAD } from '../../routes/scorm-packages.js';
import { type ObjectStore } from '../../storage/object-store.js';
import { CreatiumError, fetchFromCreatium, readCreatium, type CreatiumCall } from './call.js';
import { creatiumCall, CreatiumId, giveUp, LOOK_AGAIN_SECONDS, sendCourse } from './courses.js';
import { type Creatium } from './settings.js';

const LOOK_EVERY_MS = 15_000;
/** So that one slow download does not keep every other company waiting. */
const AT_ONCE = 3;
const READ_MS = 15_000;
// Ends well before the lease does, so two servers never bring in the same course.
const FETCH_MS = 10 * 60_000;
const RETRY_SECONDS = 120;
const NO_KEY = 'no Creatium key that opens';
const HOUR_MS = 3_600_000;
const MOST_MS = 11 * HOUR_MS;
/** Creatium knows a request for an hour after it is done. Sent again later, it would be made twice. */
const SEND_AGAIN_MS = HOUR_MS;

export interface CourseWork {
  creatium: Creatium;
  /** Where packages are kept. */
  store: ObjectStore;
  log: Log;
}

const Job = z.discriminatedUnion('status', [
  z.object({ status: z.enum(['queued', 'running', 'failed']) }),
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
    throw new Stopped('not_made');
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
  const lesson: typeof SCORM_UPLOAD = {
    ...SCORM_UPLOAD,
    add: (_db, actor, stored, launch) =>
      fillCreatiumDraft(db, course, courseId, (tx) => SCORM_UPLOAD.add(tx, actor, stored, launch)),
  };
  try {
    await takeIn(lesson, db, target, body);
  } catch (err) {
    const problem = err instanceof ApiError ? REFUSED_HERE[err.code] : undefined;
    throw problem ? new Stopped(problem) : err;
  }
  log({ level: 'info', msg: 'creatium course ready', creatiumCourseId: course.id, courseId });
}

/** Another key may be another account, which would make, and pay for, the course once more. */
async function keyChangedSince({ organisationId, createdAt }: CreatiumCourseRow, db: Database) {
  const key = await creatiumKeySummary(db, organisationId);
  return key !== undefined && key.changedAt > createdAt;
}

async function sendAgain(db: Database, course: CreatiumCourseRow, work: CourseWork) {
  if (await keyChangedSince(course, db)) {
    throw new Stopped('lost');
  }
  if (!(await creatiumCall(db, work.creatium, course.organisationId, READ_MS))) {
    // Creatium may be making it already, so this says no more than that there is no answer yet.
    throw new Error(NO_KEY);
  }
  await sendCourse(db, work.creatium, course, work.log, true);
}

async function step(db: Database, course: CreatiumCourseRow, work: CourseWork): Promise<void> {
  if (Date.now() - course.createdAt.getTime() > (course.jobId ? MOST_MS : SEND_AGAIN_MS)) {
    throw new Stopped('timed_out');
  }
  if (!course.jobId) {
    await sendAgain(db, course, work);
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

/** Sends, follows and brings in every course that is due, one after the other. */
export async function workOnCreatiumCourses(db: Database, work: CourseWork): Promise<void> {
  for (
    let course = await claimCreatiumCourse(db);
    course !== undefined;
    course = await claimCreatiumCourse(db)
  ) {
    await workOn(db, course, work);
  }
}

/** Looks for courses that are due. Any number of servers may run it at once. */
export function startCreatiumCourses(
  db: Database,
  work: CourseWork,
  everyMs = LOOK_EVERY_MS,
): () => void {
  let running = false;
  const look = async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      const lanes = Array.from({ length: AT_ONCE }, () => workOnCreatiumCourses(db, work));
      await Promise.all(lanes);
    } catch (err) {
      const msg = 'creatium courses could not be looked at';
      work.log({ level: 'error', msg, reason: reasonOf(err) });
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void look(), everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
