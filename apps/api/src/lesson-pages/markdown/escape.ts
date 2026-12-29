// Always escaped, so in what comes out a marker without a backslash is one of ours.
const MARKERS = /[\\`*_[\]+~<]/g;
const ENTITY = /&(?=#?\w+;)/g;
// A reader never sees a line break inside a text: a browser shows it as a space.
const SPACES = /[ \t\r\n]+/g;
const oneLine = (spaces: string): string => (/[\r\n]/.test(spaces) ? ' ' : spaces);

export const escapeText = (text: string): string =>
  text.replace(SPACES, oneLine).replace(MARKERS, '\\$&').replace(ENTITY, '\\&');

/** What only means something in a certain place: at the start of a line, or before a bracket. */
export const escapePlaces = (markdown: string): string =>
  markdown
    .replace(/^[#>=-]/gm, '\\$&')
    .replace(/^(\d+)([.)])(?=\s|$)/gm, '$1\\$2')
    .replace(/[!@](?=\[)/g, '\\$&');

export const isWebAddress = (value: unknown): value is string =>
  typeof value === 'string' && /^https?:\/\//i.test(value);

/** An address as it stands between round brackets. One with brackets in it goes in `<` and `>`. */
export function addressOf(url: string): string {
  const safe = url.replace(
    /[\s<>\\]/g,
    (sign) => `%${sign.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()}`,
  );
  return /[()]/.test(safe) ? `<${safe}>` : safe;
}
