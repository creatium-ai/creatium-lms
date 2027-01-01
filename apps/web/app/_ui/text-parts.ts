/** A piece of a plain text. With `href` it is an address that was written in it. */
export interface TextPart {
  text: string;
  href?: string;
}

const ADDRESS = /\b(?:https?:\/\/|mailto:)[^\s<>"]+/giu;
/** Ends a sentence, so it is not a part of the address before it. */
const AFTER = /[.,;:!?'’”*]+$/u;
const ALLOWED = new Set(['http:', 'https:', 'mailto:']);
const PAIRS = [
  ['(', ')'],
  ['[', ']'],
] as const;

const count = (text: string, character: string): number => text.split(character).length - 1;

/** Without the end of the sentence, and without a bracket that was opened before the address. */
function trimmed(found: string): string {
  const text = found.replace(AFTER, '');
  const closes = PAIRS.some(
    ([open, close]) => text.endsWith(close) && count(text, close) > count(text, open),
  );
  return closes ? trimmed(text.slice(0, -1)) : text;
}

function hrefOf(text: string): string | undefined {
  const url = URL.canParse(text) ? new URL(text) : null;
  // An address with a name in front of the host reads as another site than the one it opens.
  return url && ALLOWED.has(url.protocol) && url.username === '' ? url.href : undefined;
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

/** The beginning of a long text. An address is there whole or not at all: half of one opens another page. */
export function beginning(text: string, longest: number): { parts: TextPart[]; isWhole: boolean } {
  const parts: TextPart[] = [];
  let left = longest;
  for (const part of textParts(text)) {
    if (part.text.length > left) {
      const words = part.href ? '' : part.text.slice(0, left).replace(/\S*$/u, '').trimEnd();
      return { parts: [...parts, { text: `${words}…` }], isWhole: false };
    }
    parts.push(part);
    left -= part.text.length;
  }
  return { parts, isWhole: true };
}
