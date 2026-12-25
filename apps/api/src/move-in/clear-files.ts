import { type MediaStore } from '../storage/media-store.js';

/** Everywhere a company keeps files. */
const KINDS = ['videos', 'scorm', 'cmi5'];

/** Deletes every file of a company. It goes by their place, as the rows are gone already. */
export async function clearFiles(store: MediaStore, organisationId: string): Promise<void> {
  for (const kind of KINDS) {
    await store.deletePrefix(`${kind}/${organisationId}/`);
  }
}
