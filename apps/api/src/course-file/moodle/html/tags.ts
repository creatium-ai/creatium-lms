import { type PlainMark } from '@open-lms/contracts';

/** What the elements of a page are to us. By a map: a page can name an element as it likes. */
export const MARKS: ReadonlyMap<string, PlainMark> = new Map([
  ['b', 'bold'],
  ['strong', 'bold'],
  ['i', 'italic'],
  ['em', 'italic'],
  ['u', 'underline'],
  ['ins', 'underline'],
  ['s', 'strike'],
  ['strike', 'strike'],
  ['del', 'strike'],
  ['code', 'code'],
  ['kbd', 'code'],
  ['samp', 'code'],
  ['tt', 'code'],
  ['sub', 'subscript'],
  ['sup', 'superscript'],
]);
/** Each starts a line of its own. Everything that is not named here is read as words in a line. */
export const BOXES: ReadonlySet<string> = new Set([
  ...['address', 'article', 'aside', 'body', 'center', 'dd', 'details', 'div', 'dl', 'dt'],
  ...['fieldset', 'figcaption', 'figure', 'footer', 'form', 'header', 'html', 'li', 'main'],
  ...['nav', 'p', 'section', 'summary'],
]);
/** Never shown, or nothing by itself. Not even their words are read. */
export const UNSEEN: ReadonlySet<string> = new Set([
  ...['head', 'link', 'meta', 'noscript', 'param', 'script', 'source', 'style', 'template'],
  'title',
]);
/** Shown in Moodle, and nothing a page here can hold. */
export const LOST: ReadonlySet<string> = new Set([
  ...['applet', 'audio', 'button', 'canvas', 'embed', 'input', 'math', 'object', 'select'],
  ...['svg', 'textarea'],
]);
/** The names its editor gives: a large, a medium and a small heading are 3, 4 and 5. */
export const HEADINGS: ReadonlyMap<string, 2 | 3> = new Map([
  ['h1', 2],
  ['h2', 2],
  ['h3', 2],
  ['h4', 3],
  ['h5', 3],
  ['h6', 3],
]);
