const NOT_ONE_LINE = /[\p{Cc}\u2028\u2029]+/gu;
const HALF_A_CHARACTER = /[\uD800-\uDBFF]$/;

/** Text from elsewhere as one line that is not too long. */
export const inOneLine = (text: string, most: number): string =>
  text.replace(NOT_ONE_LINE, ' ').trim().slice(0, most).replace(HALF_A_CHARACTER, '').trim();
