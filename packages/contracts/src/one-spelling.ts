/**
 * A name told apart by eye, as it is stored: composed letters, one space for each run of any kind,
 * none at the ends. Two that look the same are then the same.
 */
export const oneSpelling = (name: string): string =>
  name.normalize('NFC').replace(/\s+/gu, ' ').trim();
