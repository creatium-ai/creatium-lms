// Letters with a stroke, and the i without a dot, are not a letter and an accent in Unicode.
const WHOLE = 'øØłŁđĐı';
const PLAIN = 'oOlLdDi';

/** `text` as a search compares it: without accents and in small letters. "cafe" finds Café. */
export const looseText = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[øØłŁđĐı]/gu, (letter) => PLAIN.charAt(WHOLE.indexOf(letter)))
    .toLocaleLowerCase();
