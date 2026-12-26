import { randomUUID } from 'node:crypto';
import {
  addCourseFromFile,
  type AuditActor,
  checkCompanyStorage,
  type CourseRow,
  type Database,
  expectFiles,
  forgetPackageLeftovers,
} from '@open-lms/db';
import { ApiError, reasonOf } from '../errors.js';
import { type RawBody } from '../http/raw-body.js';
import { type Log } from '../http/request-context.js';
import { refusal, uploadRules } from '../routes/package-import.js';
import { PackageRefused } from '../scorm/package/problems.js';
import { receiveUpload } from '../scorm/package/receive.js';
import { listZip } from '../scorm/package/zip.js';
import { type CheckedFile, checkFile, type TakenHere } from './check-file.js';
import { type Stores } from './entries.js';
import { Files } from './files.js';
import { toolsIn } from './format.js';
import { COURSE_FILE_LIMITS } from './limits.js';
import { newCourse } from './new-course.js';
import { InnerPackageRefused } from './refused.js';
import {
  type Places,
  placesFor,
  prefixesOf,
  requireStores,
  storeUploads,
} from './store-uploads.js';

export interface ImportContext {
  db: Database;
  stores: Stores;
  actor: AuditActor;
  log: Log;
  here: TakenHere;
}

const tookTooLong = (): ApiError =>
  new ApiError('storage_unavailable', 'Storing the files took too long. Try again.');

/** What cannot be removed now stays on the list of the sweep, which comes for it later. */
async function removeUploads({ db, stores, log }: ImportContext, places: Places): Promise<void> {
  for (const prefix of prefixesOf(places)) {
    const store = prefix === places.video?.storageKey ? stores.videos : stores.packages;
    try {
      await store?.deletePrefix(prefix);
      await forgetPackageLeftovers(db, [prefix]);
    } catch (err) {
      const error = reasonOf(err);
      log({
        level: 'error',
        msg: 'files of a course not removed yet',
        storagePrefix: prefix,
        error,
      });
    }
  }
}

/** Stores the uploads, and then makes the course with everything in it, or leaves nothing. */
async function addCourse(context: ImportContext, checked: CheckedFile): Promise<CourseRow> {
  const { db, actor, stores } = context;
  const id = randomUUID();
  const places = placesFor(actor.organisationId, id, checked);
  await expectFiles(db, actor.organisationId, prefixesOf(places));
  let isMade = false;
  try {
    const uploaded = await storeUploads(stores, checked, places);
    const result = await addCourseFromFile(db, actor, newCourse(id, { checked, places, uploaded }));
    if (result.status === 'files_gone') {
      throw tookTooLong();
    }
    isMade = true;
    return result.course;
  } finally {
    if (!isMade) {
      await removeUploads(context, places);
    }
  }
}

function told(log: Log, err: unknown): unknown {
  const refused = err instanceof PackageRefused ? refusal(err) : err;
  if (refused instanceof ApiError && refused.code === 'package_refused') {
    // Where in the file is for whoever sent it: the names in it are not for the log.
    const code = err instanceof InnerPackageRefused ? err.problem : 'course';
    log({
      level: 'info',
      msg: 'course file refused',
      code: err instanceof PackageRefused ? err.code : code,
    });
  }
  return refused;
}

export interface MadeFromFile {
  course: CourseRow;
  toolsLeftOut: ReturnType<typeof toolsIn>;
}

/** Makes a new draft from the file of a course. Whatever is wrong with the file, nothing stays. */
export async function importCourse(context: ImportContext, raw: RawBody): Promise<MadeFromFile> {
  const { db, stores, log, here } = context;
  const { organisationId } = context.actor;
  await checkCompanyStorage(db, organisationId, raw.length ?? 1);
  try {
    const received = await receiveUpload(raw, uploadRules(organisationId));
    try {
      const files = new Files(await listZip(received.path, COURSE_FILE_LIMITS));
      const checked = await checkFile(files, here);
      requireStores(stores, checked);
      await checkCompanyStorage(db, organisationId, checked.bytes);
      const course = await addCourse(context, checked);
      return { course, toolsLeftOut: toolsIn(checked.course) };
    } finally {
      await received.discard();
    }
  } catch (err) {
    throw told(log, err);
  }
}
