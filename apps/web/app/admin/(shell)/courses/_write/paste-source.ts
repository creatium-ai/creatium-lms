import { without } from './paste-cut';

/**
 * Whether plain text is the source of a page: somebody copied the code, and means what it shows.
 * Words with a `<` in them, a tag that is only named, and code that has tags in it stay text.
 */

const FULL_PAGE = /^\s*(?:<\?xml[^>]*>\s*)?(?:<!doctype\s+html|<html[\s>])/i;
/** More than a page holds many times over. Nothing longer is read as code. */
const MOST = 2_000_000;

const list = (names: string): ReadonlySet<string> => new Set(names.split(' '));
/** What stands alone. */
const ALONE = list('br hr img input meta link col wbr source area base');
/** What may be left open in good HTML. */
const LEFT_OPEN = list('p li td th tr dt dd thead tbody tfoot colgroup');
const PAIRED = list(
  'a abbr address article aside b big blockquote body caption center cite code del details dfn ' +
    'div dl em figcaption figure font footer form h1 h2 h3 h4 h5 h6 head header i ins kbd main ' +
    'mark nav ol pre q s samp section small span strike strong style sub summary sup table title ' +
    'tt u ul var button label script iframe svg',
);

/** Notes and scripts hold words that are not on the page, and styles hold what looks like code. */
const NOT_SHOWN = [
  ['<!--', '-->'],
  ['<script', '</script'],
  ['<style', '</style'],
] as const;
const TAG = /<(\/?)([a-z][a-z\d]*)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'"<>])*>/g;
/** A part of an app is written like a tag, with a capital and small letters. */
const APP_PART = /<\/?[A-Z]+[a-z][A-Za-z.]*[\s/>]/;
const CODE = [
  /=>|\)\s*\{/,
  /^[ \t]*(?:const|let|var)\s+[\w{[].*=/m,
  /^[ \t]*import\s.+\sfrom\s/m,
  /^[ \t]*[}\])][}\]);,]*[ \t\r]*$/m,
  /[\w\])]\s*=\s*["'`]/,
];

const isKnown = (name: string): boolean =>
  PAIRED.has(name) || LEFT_OPEN.has(name) || ALONE.has(name);

/** How many tags close what they opened, and how many do not. */
function pairsIn(shown: string): { pairs: number; odd: number } {
  const open: string[] = [];
  /** How many of each are open, so that a tag that closes nothing is not looked for. */
  const left = new Map<string, number>();
  const count = (name: string, by: number) => left.set(name, (left.get(name) ?? 0) + by);
  let pairs = 0;
  let odd = 0;
  for (const [, close, name = ''] of shown.matchAll(TAG)) {
    if (!isKnown(name) || ALONE.has(name)) {
      continue;
    }
    if (!close) {
      open.push(name);
      count(name, 1);
      continue;
    }
    if (!left.get(name)) {
      odd += 1;
      continue;
    }
    const closed = open.splice(open.lastIndexOf(name));
    closed.forEach((one) => count(one, -1));
    pairs += 1;
    odd += closed.filter((one) => one !== name && !LEFT_OPEN.has(one)).length;
  }
  return { pairs, odd: odd + open.filter((name) => !LEFT_OPEN.has(name)).length };
}

function isCode(shown: string): boolean {
  const words = shown.replace(TAG, '');
  return CODE.some((sign) => sign.test(words));
}

/** Part of a page that was cut out of it can have a few tags without their other half. */
const MOSTLY = 3;

export function isHtmlSource(text: string): boolean {
  if (!text.includes('<') || text.length > MOST) {
    return false;
  }
  if (FULL_PAGE.test(text)) {
    return true;
  }
  const shown = NOT_SHOWN.reduce(
    (left, [start, end]) => without(left, start, end),
    text.toLowerCase(),
  );
  if (APP_PART.test(text) || isCode(shown)) {
    return false;
  }
  const { pairs, odd } = pairsIn(shown);
  return pairs > 0 && pairs >= odd * MOSTLY;
}
