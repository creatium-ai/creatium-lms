import { ContentUrl } from './content.js';

/** Longer than any embed code: nobody pastes a whole page by accident and waits for it. */
export const MAX_EMBED_LENGTH = 10_000;

const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
};
const REFERENCE = /&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|quot|apos|lt|gt));/gi;
const LAST_CODE_POINT = 0x10_ff_ff;
const HEX = 16;

function characterOf(whole: string, hex?: string, decimal?: string, name?: string): string {
  if (name) {
    return NAMED[name.toLowerCase()] ?? whole;
  }
  const code = hex ? Number.parseInt(hex, HEX) : Number(decimal);
  return code <= LAST_CODE_POINT ? String.fromCodePoint(code) : whole;
}

const decoded = (text: string): string => text.replace(REFERENCE, characterOf);

const FRAME = /<iframe(?=[\s/>])/gi;
/** One attribute after another, so that a `src=` inside the value of another one is not taken. */
const ATTRIBUTE = /[\s/]*([^\s/>=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/y;

/** The `src` of the tag whose attributes start here. As in a browser, the first one counts. */
function sourceAt(code: string, start: number): string | undefined {
  ATTRIBUTE.lastIndex = start;
  for (let found = ATTRIBUTE.exec(code); found; found = ATTRIBUTE.exec(code)) {
    const [, name = '', double, single, bare] = found;
    if (name.toLowerCase() === 'src') {
      return double ?? single ?? bare;
    }
  }
  return undefined;
}

/** Whether this is an embed code, good or bad, and not an address. */
export const isEmbedCode = (text: string): boolean => /<iframe\b|&lt;iframe\b/i.test(text);

/**
 * The https address one embed code frames, or undefined when it holds none or more than one. All
 * the rest of the code is dropped: it is never kept and never drawn.
 */
export function embedAddress(text: string): string | undefined {
  if (text.length > MAX_EMBED_LENGTH) {
    return undefined;
  }
  // A code copied out of a page's source is escaped, with or without the element around it.
  const code = /<iframe\b/i.test(text) ? text : decoded(text);
  const [frame, ...others] = code.matchAll(FRAME);
  const isWhole = frame !== undefined && code.includes('>', frame.index);
  if (!isWhole || others.length > 0) {
    return undefined;
  }
  const source = sourceAt(code, frame.index + frame[0].length);
  // Older codes leave the scheme to the page they are in, and the course page is on https.
  const address = decoded(source ?? '')
    .trim()
    .replace(/^\/\//, 'https://');
  const url = ContentUrl.safeParse(address);
  return url.success && url.data.startsWith('https:') ? url.data : undefined;
}
