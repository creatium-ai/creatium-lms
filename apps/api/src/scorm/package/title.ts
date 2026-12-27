import { MAX_TITLE_LENGTH } from '@open-lms/contracts';

const HALF_A_CHARACTER = /[\uD800-\uDBFF]$/;

/** A title from a manifest, as long as that of a lesson may be. A manifest itself has no such limit. */
export const shortTitle = (title: string): string =>
  title.length > MAX_TITLE_LENGTH
    ? title.slice(0, MAX_TITLE_LENGTH).replace(HALF_A_CHARACTER, '')
    : title;
