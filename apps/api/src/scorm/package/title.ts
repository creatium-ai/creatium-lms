import { cutText, MAX_TITLE_LENGTH } from '@open-lms/contracts';

/** A title from a manifest, as long as that of a lesson may be. A manifest itself has no such limit. */
export const shortTitle = (title: string): string => cutText(title, MAX_TITLE_LENGTH);
