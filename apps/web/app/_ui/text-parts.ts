/** A piece of a plain text. With `href` it is an address that was written in it. */
export interface TextPart {
  text: string;
  href?: string;
}

/** An address ends at a space, a quote, a tag, or a mark that is not drawn. */
const ADDRESS =
  /\b(?:https?:\/\/|mailto:)[^\s<>"\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]+/giu;
/** Ends a sentence, so it is not a part of the address before it. */
const AFTER = new Set(".,;:!?'’”*");
const ALLOWED = new Set(['http:', 'https:', 'mailto:']);
const PAIRS = [
  ['(', ')'],
  ['[', ']'],
] as const;

const count = (text: string, character: string): number => text.split(character).length - 1;

/** Without the end of the sentence, and without a bracket that was opened before the address. */
function trimmed(found: string): string {
  // How many more of each bracket are closed in it than opened.
  const closed = new Map(
    PAIRS.map(([open, close]): [string, number] => [
      close,
      count(found, close) - count(found, open),
    ]),
  );
  let end = found.length;
  for (; end > 0; end -= 1) {
    const last = found[end - 1] ?? '';
    const more = closed.get(last) ?? 0;
    if (!AFTER.has(last) && more <= 0) {
      break;
    }
    closed.set(last, more - 1);
  }
  return found.slice(0, end);
}

function hrefOf(text: string): string | undefined {
  const url = URL.canParse(text) ? new URL(text) : null;
  // An address with a name in front of the host reads as another site than the one it opens.
  const isNamed = url !== null && (url.username !== '' || url.password !== '');
  return url && ALLOWED.has(url.protocol) && !isNamed ? url.href : undefined;
}

/** A plain text in pieces, so its web and mail addresses can be links. It is never read as HTML. */
export function textParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const { 0: found, index } of text.matchAll(ADDRESS)) {
    const address = trimmed(found);
    const href = hrefOf(address);
    if (href !== undefined) {
      parts.push({ text: text.slice(from, index) }, { text: address, href });
      from = index + address.length;
    }
  }
  return [...parts, { text: text.slice(from) }].filter((part) => part.text !== '');
}

/** Longer than a word: a language without spaces, which can be cut anywhere. */
const PART_OF_WORD = /(?:^|\s)\S{0,40}$/u;

/** As much as fits, without a part of a word and without half an emoji. */
const fitting = (text: string, longest: number): string =>
  text
    .slice(0, longest)
    .replace(/[\uD800-\uDBFF]$/, '')
    .replace(PART_OF_WORD, '')
    .trimEnd();

/** The beginning of a long text. An address is there whole or not at all: half of one opens another page. */
export function beginning(text: string, longest: number): { parts: TextPart[]; isWhole: boolean } {
  const parts: TextPart[] = [];
  let left = longest;
  for (const part of textParts(text)) {
    if (part.text.length > left) {
      const words = part.href ? '' : fitting(part.text, left);
      return { parts: [...parts, { text: `${words}…` }], isWhole: false };
    }
    parts.push(part);
    left -= part.text.length;
  }
  return { parts, isWhole: true };
}
