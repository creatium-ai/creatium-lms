import { type MediaStore } from '../storage/media-store.js';

/** Everywhere a company keeps files. */
export const KINDS = ['videos', 'scorm', 'cmi5', 'lesson-files'];

/**
 * Deletes every file of a company. It goes by their place, as the rows are gone already.
 * `mayGoOn` is asked before anything goes, and throws to leave the rest.
 */
export async function clearFiles(
  store: MediaStore,
  organisationId: string,
  mayGoOn?: () => Promise<void>,
): Promise<void> {
  for (const kind of KINDS) {
    await store.deletePrefix(`${kind}/${organisationId}/`, mayGoOn);
  }
}
