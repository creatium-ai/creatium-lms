const COPY_OF = 'Copy of ';
/** As long as the API and the table let a title be. */
const MAX_TITLE = 200;
const HALF_A_CHARACTER = /[\uD800-\uDBFF]$/;

/** The end of a long title is cut off, never through the middle of a character. */
export const copyTitle = (title: string): string =>
  `${COPY_OF}${title}`.slice(0, MAX_TITLE).replace(HALF_A_CHARACTER, '').trim();
