const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
};
const LAST_CHARACTER = 0x10ffff;

/** A sign written as a name or a number, such as `&amp;`. */
export const ENTITY = /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,4}));/iy;
const PLAIN = new RegExp(`\\\\([!-/:-@[-\`{-~])|${ENTITY.source}`, 'gi');

const canBeKept = (code: number): boolean =>
  code > 0 && code <= LAST_CHARACTER && (code < 0xd800 || code > 0xdfff);

/** The sign that is meant. One that is not known stays as it is written. */
export function signOf([whole, decimal, hex, name]: readonly (string | undefined)[]): string {
  if (name !== undefined) {
    return (Object.hasOwn(NAMED, name) ? NAMED[name] : whole) ?? '';
  }
  const code = decimal === undefined ? parseInt(hex ?? '', 16) : Number(decimal);
  return canBeKept(code) ? String.fromCodePoint(code) : (whole ?? '');
}

/** Words that can hold no marks, as the description of a picture. */
export const plainText = (raw: string): string =>
  raw.replace(PLAIN, (whole, escaped: string | undefined, ...groups: (string | undefined)[]) =>
    escaped === undefined ? signOf([whole, ...groups.slice(0, 3)]) : escaped,
  );
