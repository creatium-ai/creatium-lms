import { type CheckedCourseFile } from '@open-lms/contracts';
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
import { listZip } from '../scorm/package/zip.js';
import { addCourse } from './add-course.js';
import { checkFile, type CheckedFile } from './check-file.js';
import { type TakenHere } from './check-videos.js';
import { type Stores } from './entries.js';
import { Files } from './files.js';
import { type LtiSettings } from '../lti/settings.js';
import { restoreChoices } from './tool-choices.js';
import { toolsIn } from './format.js';
import { lookAtUploads } from './look-at-uploads.js';
import { previewOf } from './preview.js';
import { COURSE_FILE_LIMITS } from './limits.js';
import { idOfTry, isMadeWith } from './once.js';
import { InnerPackageRefused, refusedFile, refusedZip } from './refused.js';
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
  /** False when an earlier try with the same key made it. */
  isNew: boolean;
}

async function readFile(context: ImportContext, path: string): Promise<CheckedFile> {
  const files = new Files(await listZip(path, COURSE_FILE_LIMITS));
  const checked = await checkFile(files, context.here);
  checked.tools = await restoreChoices(context, checked.course);
  return checked;
}

/** What a good file can still be refused for here, before anything of it is stored. */
async function checkFits(
  { db, stores, actor }: ImportContext,
  checked: CheckedFile,
): Promise<void> {
  // A tool may be left out. Its lesson counts here: the course had one, and the answer names it.
  const lessons = shownIn(
    checked.course.modules?.map(({ hidden, lessons: items }) => ({ hidden, items })) ?? [],
  );
  if (lessons.length > 0 && lessons.every((lesson) => lesson.optional)) {
    throw refusedFile('Keep at least one required lesson in the course.');
  }
  requireStores(stores, checked);
  await checkCompanyStorage(db, actor.organisationId, checked.bytes);
}

async function fromFile(
  context: ImportContext,
  path: string,
  { id, before }: Awaited<ReturnType<typeof idOfTry>>,
): Promise<MadeFromFile> {
  const checked = await readFile(context, path);
  const toolsLeftOut = toolsIn(checked.course, checked.tools);
  if (before) {
    return { course: before, toolsLeftOut, isNew: false };
  }
  await checkFits(context, checked);
  return { ...(await addCourse(context, id, checked)), toolsLeftOut };
}

/** Keeps an upload for as long as `work` takes, and says in the log why one is refused. */
async function withUpload<T>(
  { log, actor }: ImportContext,
  raw: RawBody,
  work: (path: string) => Promise<T>,
): Promise<T> {
  try {
    const received = await receiveUpload(raw, uploadRules(actor.organisationId));
    try {
      return await work(received.path);
    } finally {
      await received.discard();
    }
  } catch (err) {
    throw told(log, err);
  }
}

/**
 * What a file would make, after every check that an import makes. `key` is that of the import to
 * come: where its course is there already, no room is needed any more.
 */
export async function checkCourseFile(
  context: ImportContext,
  raw: RawBody,
  key?: string,
): Promise<CheckedCourseFile> {
  const { db, actor } = context;
  const isMade = await isMadeWith(db, actor, key);
  if (!isMade) {
    await checkCompanyStorage(db, actor.organisationId, raw.length ?? 1);
  }
  return withUpload(context, raw, async (path) => {
    const checked = await readFile(context, path);
    if (isMade) {
      return previewOf(checked);
    }
    await checkFits(context, checked);
    const isWhole = await lookAtUploads(path, checked);
    return { ...previewOf(checked), ...(!isWhole && { uploadsLater: true }) };
  });
}

/**
 * Makes a new draft from the file of a course. Whatever is wrong with the file, nothing stays.
 * `key` stands for one press: asked again with it, the answer is the course that was made.
 */
export async function importCourse(
  context: ImportContext,
  raw: RawBody,
  key?: string,
): Promise<MadeFromFile> {
  const { db, actor } = context;
  const asked = await idOfTry(db, actor, key);
  if (!asked.before) {
    await checkCompanyStorage(db, actor.organisationId, raw.length ?? 1);
  }
  return withUpload(context, raw, (path) => fromFile(context, path, asked));
}
