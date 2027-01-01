import { COURSE_BACKUP_PLACE, type MovedFileName } from '@open-lms/db';
import { type MediaStore } from '../storage/media-store.js';

/** Where a company keeps each kind of file. */
export const PLACES: Record<MovedFileName['of'], string> = {
  video: 'videos',
  scorm: 'scorm',
  cmi5: 'cmi5',
  file: 'lesson-files',
};

/**
 * Deletes every file of a company. It goes by their place, as the rows are gone already.
 * `mayGoOn` is asked before anything goes, and throws to leave the rest.
 */
export async function clearFiles(
  store: MediaStore,
  organisationId: string,
  mayGoOn?: () => Promise<void>,
): Promise<void> {
  for (const kind of [...Object.values(PLACES), COURSE_BACKUP_PLACE]) {
    await store.deletePrefix(`${kind}/${organisationId}/`, mayGoOn);
  }
}
