import {
  type AuditActor,
  checkCompanyStorage,
  type CourseRow,
  type Database,
  shownIn,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type RawBody } from '../http/raw-body.js';
import { type Log } from '../http/request-context.js';
import { uploadRules } from '../routes/package-import.js';
import { PackageRefused } from '../scorm/package/problems.js';
import { receiveUpload } from '../scorm/package/receive.js';
import { listZip, type ZipListing } from '../scorm/package/zip.js';
import { addCourse } from './add-course.js';
import { checkFile } from './check-file.js';
import { type TakenHere } from './check-videos.js';
import { type Stores } from './entries.js';
import { Files } from './files.js';
import { type LtiSettings } from '../lti/settings.js';
import { restoreChoices } from './tool-choices.js';
import { toolsIn } from './format.js';
import { COURSE_FILE_LIMITS } from './limits.js';
import { idOfTry } from './once.js';
import { InnerPackageRefused, refusedFile, refusedZip } from './refused.js';
import { withRoomsHere } from './rooms.js';
import { requireStores } from './store-uploads.js';

export interface ImportContext {
  settings?: LtiSettings;
  db: Database;
  stores: Stores;
  actor: AuditActor;
  log: Log;
  here: TakenHere;
}

function told(log: Log, err: unknown): unknown {
  const refused = err instanceof PackageRefused ? refusedZip(err) : err;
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
  roomsLeftOut?: Awaited<ReturnType<typeof withRoomsHere>>['roomsLeftOut'];
  /** False when an earlier try with the same key made it. */
  isNew: boolean;
}

async function fromFile(
  context: ImportContext,
  files: Files,
  { id, before }: Awaited<ReturnType<typeof idOfTry>>,
): Promise<MadeFromFile> {
  const { db, stores, here, actor } = context;
  const checked = await checkFile(files, here);
  checked.tools = await restoreChoices(context, checked.course);
  const { course, roomsLeftOut } = await withRoomsHere(db, actor.organisationId, checked.course);
  checked.course = course;
  const leftOut = { toolsLeftOut: toolsIn(course, checked.tools), roomsLeftOut };
  if (before) {
    return { course: before, ...leftOut, isNew: false };
  }
  // A tool may be left out. Its lesson counts here: the course had one, and the answer names it.
  const lessons = shownIn(
    course.modules?.map(({ hidden, lessons: items }) => ({ hidden, items })) ?? [],
  );
  if (lessons.length > 0 && lessons.every((lesson) => lesson.optional)) {
    throw refusedFile('Keep at least one required lesson in the course.');
  }
  requireStores(stores, checked);
  await checkCompanyStorage(db, actor.organisationId, checked.bytes);
  return { ...(await addCourse(context, id, checked)), ...leftOut };
}

/** What is in an upload, as the files of a course file. */
type ListUpload = (path: string) => Promise<ZipListing>;
const listCourseFile: ListUpload = (path) => listZip(path, COURSE_FILE_LIMITS);

/**
 * Makes a new draft from the file of a course. Whatever is wrong with the file, nothing stays.
 * `key` stands for one press: asked again with it, the answer is the course that was made.
 * `list` can read a file of another LMS as one of ours: every check of ours then holds for it.
 */
export async function importCourse(
  context: ImportContext,
  raw: RawBody,
  key?: string,
  list = listCourseFile,
): Promise<MadeFromFile> {
  const { db, log, actor } = context;
  const { organisationId } = actor;
  const asked = await idOfTry(db, actor, key);
  if (!asked.before) {
    await checkCompanyStorage(db, organisationId, raw.length ?? 1);
  }
  try {
    const received = await receiveUpload(raw, uploadRules(organisationId));
    try {
      return await fromFile(context, new Files(await list(received.path)), asked);
    } finally {
      await received.discard();
    }
  } catch (err) {
    throw told(log, err);
  }
}
