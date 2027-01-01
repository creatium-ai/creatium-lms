import { MAX_INDENT } from '@open-lms/contracts';
import { pixelsOf } from './paste-size';

/** Where the lines of a pasted page stand, said the way a page of ours says it. */

const LINES = 'p, h1, h2, h3, h4, h5, h6';
const BLOCKS = `${LINES}, div, section, article, center, ul, ol, table, pre, blockquote, hr`;
/** What can hold words with no line of their own around them. */
const HOLDERS = 'div, section, article, center, td, th, dd, dt, figcaption, address';
const SIDES: Readonly<Record<string, string>> = {
  ...{ center: 'center', '-webkit-center': 'center', middle: 'center' },
  ...{ right: 'end', end: 'end', '-webkit-right': 'end', justify: 'justify' },
};

/** A table and a picture say with `align` where they stand, not their words. */
const OWN_PLACE = new Set(['TABLE', 'IMG', 'HR']);

function saidOf(part: HTMLElement): string {
  if (part.style.textAlign) {
    return part.style.textAlign;
  }
  if (part.tagName === 'CENTER') {
    return 'center';
  }
  return OWN_PLACE.has(part.tagName) ? '' : (part.getAttribute('align') ?? '').toLowerCase();
}

/** In pixels: half an inch, as a step of Word and of Google Docs. */
const STEP = 48;
const isInside = (line: HTMLElement): boolean => line.closest('li, td, th') !== null;

function indentOf(line: HTMLElement): number {
  const room = isInside(line) ? 0 : (pixelsOf(line.style.marginLeft) ?? 0);
  return Math.min(Math.max(Math.round(room / STEP), 0), MAX_INDENT);
}

/** The words of a part that are on no line yet, on one. */
function lineOf(part: HTMLElement): HTMLElement {
  const line = part.ownerDocument.createElement('p');
  line.append(...part.childNodes);
  part.append(line);
  return line;
}

function place(line: HTMLElement, side: string | undefined, indent: number): void {
  if (side) {
    line.dataset['align'] = side;
  }
  if (indent > 0) {
    line.dataset['indent'] = String(indent);
  }
}

/** Mail programs write a line that is moved in as a quote without an edge. */
function movedIn(body: HTMLElement): void {
  for (const quote of body.querySelectorAll<HTMLElement>('blockquote[style]')) {
    if (!/border(?:-\w+)?\s*:\s*(?:none|0)/i.test(quote.getAttribute('style') ?? '')) {
      continue;
    }
    const part = quote.ownerDocument.createElement('div');
    part.append(...quote.childNodes);
    quote.replaceWith(part);
    const lines = part.querySelector(BLOCKS)
      ? part.querySelectorAll<HTMLElement>(':scope > p, :scope > div')
      : [part];
    lines.forEach((line) => (line.style.marginLeft = `${STEP}px`));
  }
}

const holdsWords = (part: HTMLElement): boolean =>
  part.matches(HOLDERS) && part.textContent.trim() !== '' && !part.querySelector(BLOCKS);

/** Words with no line of their own get one, when there is something to say about it. */
function placeWords(part: HTMLElement, side: string | undefined, indent: number): void {
  if (side || indent > 0) {
    place(lineOf(part), side, indent);
  }
}

export function lineLooks(body: HTMLElement): void {
  movedIn(body);
  // A part always comes after the one it is in.
  const sides = new Map<Element, string | undefined>();
  for (const part of body.querySelectorAll<HTMLElement>('*')) {
    const said = saidOf(part);
    const side = said ? SIDES[said] : sides.get(part.parentElement ?? body);
    sides.set(part, side);
    if (part.matches(LINES)) {
      place(part, side, indentOf(part));
    } else if (holdsWords(part)) {
      placeWords(part, side, indentOf(part));
    }
  }
}

const GAPS = /^ +| {2,}/g;
const TAB = '    ';
const TYPED = 'kbd, samp, tt';

/** Code keeps its lines and its gaps. A page has no box for it, so each line is code of its own. */
export function codeLines(body: HTMLElement): void {
  for (const part of body.querySelectorAll(TYPED)) {
    const code = part.ownerDocument.createElement('code');
    code.append(...part.childNodes);
    part.replaceWith(code);
  }
  for (const block of body.querySelectorAll('pre')) {
    const { ownerDocument: page } = block;
    block.querySelectorAll('br').forEach((end) => end.replaceWith('\n'));
    const line = page.createElement('p');
    const text = (block.textContent ?? '').replace(/\r\n?/g, '\n').replace(/^\n|\n$/g, '');
    text.split('\n').forEach((words, at) => {
      const code = page.createElement('code');
      const spaced = words.replaceAll('\t', TAB);
      code.textContent = spaced.replace(GAPS, (gap) => '\u00a0'.repeat(gap.length));
      line.append(...(at > 0 ? [page.createElement('br')] : []), ...(words ? [code] : []));
    });
    block.replaceWith(line);
  }
}
