import {
  addCourseFromFile,
  courseAfterFailure,
  type CourseFromFile,
  type CourseFromFileResult,
  expectFiles,
  forgetPackageLeftovers,
} from '@open-lms/db';
import { ApiError, reasonOf } from '../errors.js';
import { type CheckedFile } from './check-file.js';
import { type ImportContext } from './import.js';
import { newCourse } from './new-course.js';
import { deletedSince } from './once.js';
import { type Places, placesFor, prefixesOf, storeUploads } from './store-uploads.js';

const tookTooLong = (): ApiError =>
  new ApiError('storage_unavailable', 'Storing the files took too long. Try again.');

/** What cannot be removed now stays on the list of the sweep, which comes for it later. */
async function removeUploads({ db, stores, log }: ImportContext, places: Places): Promise<void> {
  const films = new Set([...places.videos.values()].map(({ storageKey }) => storageKey));
  for (const prefix of prefixesOf(places)) {
    const store = films.has(prefix) ? stores.videos : stores.packages;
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

async function stored(
  context: ImportContext,
  { id, checked, places }: { id: string; checked: CheckedFile; places: Places },
): Promise<CourseFromFile> {
  try {
    const uploaded = await storeUploads(context.stores, checked, places);
    return newCourse(id, { checked, places, uploaded });
  } catch (err) {
    await removeUploads(context, places);
    throw err;
  }
}

/** The files go only when it is known that the course is not there. If not, the sweep decides. */
async function saved(
  context: ImportContext,
  made: CourseFromFile,
  places: Places,
): Promise<CourseFromFileResult> {
  const { db, actor } = context;
  try {
    return await addCourseFromFile(db, actor, made);
  } catch (err) {
    const about = { id: made.id, storagePrefixes: prefixesOf(places) };
    const found = await courseAfterFailure(db, actor.organisationId, about).catch(() => {
      throw err;
    });
    if (found?.course.deletedAt) {
      // Its files stay, as it can come back.
      throw deletedSince();
    }
    if (found) {
      return found;
    }
    await removeUploads(context, places);
    throw err;
  }
}

/** Stores the uploads, and then makes the course with everything in it, or leaves nothing. */
export async function addCourse(context: ImportContext, id: string, checked: CheckedFile) {
  const places = placesFor(context.actor.organisationId, id, checked);
  await expectFiles(context.db, context.actor.organisationId, prefixesOf(places));
  const result = await saved(context, await stored(context, { id, checked, places }), places);
  if (result.status !== 'made') {
    await removeUploads(context, places);
  }
  switch (result.status) {
    case 'files_gone':
      throw tookTooLong();
    case 'deleted':
      throw deletedSince();
    default:
      return { course: result.course, isNew: result.status === 'made' };
  }
}
