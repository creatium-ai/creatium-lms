import {
  companiesMissingReadyCourses,
  type Database,
  giveReadyCourses,
  unknownReadyCompanies,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';
import { type SampleCourses } from './settings.js';

const EVERY_MS = 15 * 60 * 1000;

/** The install itself gives them, so the audit log names no person. */
const install = (organisationId: string) => ({ organisationId, id: null, requestId: null });

const failed = (log: Log, organisationId: string, error: unknown): void =>
  log({
    level: 'error',
    msg: 'ready-made content not added, it will be tried again',
    organisationId,
    error: reasonOf(error),
  });

/** For a company made just now. It never fails: `startReadyCourses` repairs what is missed here. */
export async function giveToNewCompany(
  db: Database,
  organisationId: string,
  courses: SampleCourses | undefined,
  log: Log,
): Promise<void> {
  if (!courses) {
    return;
  }
  try {
    await giveReadyCourses(db, install(organisationId), courses);
  } catch (error) {
    failed(log, organisationId, error);
  }
}

/** Gives each company the courses it never had, in a transaction of its own. */
export async function giveToEveryCompany(db: Database, courses: SampleCourses, log: Log) {
  const counts = { succeeded: 0, failed: 0 };
  for (const organisationId of await companiesMissingReadyCourses(db, courses)) {
    try {
      const now = await giveReadyCourses(db, install(organisationId), courses, { skipBusy: true });
      counts.succeeded += now ? 1 : 0;
    } catch (error) {
      // One company's trouble must not keep the courses from the others.
      counts.failed += 1;
      failed(log, organisationId, error);
    }
  }
  if (counts.succeeded > 0) {
    log({ level: 'info', msg: 'ready-made content added', companies: counts.succeeded });
  }
  return counts;
}

/** Says which ids in `onlyFor` are no company's, and nothing of the courses that name them. */
export async function reportUnknownCompanies(
  db: Database,
  courses: SampleCourses,
  log: Log,
): Promise<void> {
  for (const organisationId of await unknownReadyCompanies(db, courses)) {
    log({
      level: 'warn',
      msg: 'LMS_SAMPLE_COURSE_FILE names a company in onlyFor that does not exist',
      organisationId,
    });
  }
}

/** Looks now and then every quarter of an hour. Safe on several API servers at once. */
export function startReadyCourses(
  db: Database,
  courses: SampleCourses,
  log: Log,
  everyMs = EVERY_MS,
): () => void {
  let reported = false;
  const work = async () => {
    let counts = { succeeded: 0, failed: 0 };
    try {
      counts = await giveToEveryCompany(db, courses, log);
      if (!reported) {
        await reportUnknownCompanies(db, courses, log);
        reported = true;
      }
      return counts;
    } catch (error) {
      log({
        level: 'error',
        msg: 'companies without ready-made content could not be checked',
        error: reasonOf(error),
      });
      return { ...counts, failed: counts.failed + 1 };
    }
  };
  return jobSchedule({ db, name: 'ready-made-courses', log, everyMs, work });
}
