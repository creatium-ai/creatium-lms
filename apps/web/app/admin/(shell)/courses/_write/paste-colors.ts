import type { PageColor } from '@open-lms/contracts';
import { contrastRatio } from '@open-lms/maker-ui/colors';
import { NIGHT, ownWords, PAPER } from '../../../../_brand/lesson-colors';
import { hexOf, rangeOf } from './paste-hex';

/**
 * What another program has colored, in colors a page can have. Each look of a page moves such a
 * color as far as it must to be read, so what is kept here is only what was meant.
 */

/** The softest colors of Google Docs are this close to gray. The grays of most pages are closer. */
const COLORFUL = 15;
const PALE = 245;
const DARK = 60;

/** Null for white and black as well: they are the sheet of a light page and of a dark one. */
function groundOf(color: string): PageColor | null {
  const hex = hexOf(color);
  if (hex === null) {
    return null;
  }
  const { least, most } = rangeOf(hex);
  if (least > PALE || most < DARK) {
    return null;
  }
  return most - least >= COLORFUL ? hex.toUpperCase() : 'gray';
}

/** The ink of most sites is nearly black, with a little blue in it. That is no color. */
const INK_RANGE = 40;
const INK_DARK = 100;
/** Words this close to white were on a dark page. On ours they are as all others. */
const LOST_ON_WHITE = 1.6;
const READS = 4.5;

const readsEverywhere = (hex: string): boolean => {
  const { light, dark } = ownWords(hex);
  return contrastRatio(light, PAPER) >= READS && contrastRatio(dark, NIGHT) >= READS;
};

/** The color of words. Null: they look as the page has them. */
export function wordColorOf(color: string): PageColor | null {
  const hex = hexOf(color);
  if (hex === null || contrastRatio(hex, '#FFFFFF') < LOST_ON_WHITE) {
    return null;
  }
  const { least, most } = rangeOf(hex);
  if (most - least < INK_RANGE) {
    return most < INK_DARK ? null : 'gray';
  }
  return readsEverywhere(hex) ? hex.toUpperCase() : null;
}

const colorOf = (part: HTMLElement): string =>
  part.style.backgroundColor || (part.getAttribute('bgcolor') ?? '');

function name(part: HTMLElement, kind: 'highlight' | 'cell', color: PageColor): void {
  part.dataset[kind] = color;
  part.dataset['pageColor'] = color;
}

const BLOCKS = 'p, div, ul, ol, table, h1, h2, h3, h4, h5, h6, pre, blockquote';
const WORDS = 'span, font, mark, b, strong, i, em, u, a';

// Chrome adds the page background to the inline wrapper around a single-line selection.
const isClipboardWrapper = (part: HTMLElement): boolean =>
  part.tagName === 'SPAN' &&
  part.style.display === 'inline' &&
  part.style.getPropertyPriority('display') === 'important' &&
  part.style.cssFloat === 'none';

/** Gray behind words is the sheet of some page more often than a mark of someone. */
function highlightOf(part: HTMLElement): PageColor | null {
  const ground = groundOf(colorOf(part));
  if (ground !== null && ground !== 'gray') {
    return ground;
  }
  return part.tagName === 'MARK' ? 'accent' : null;
}

/** The fills of cells, also of a whole row, and what is highlighted. */
export function pageColors(body: HTMLElement): void {
  for (const cell of body.querySelectorAll<HTMLElement>('td, th')) {
    const ground = groundOf(
      colorOf(cell) || (cell.parentElement ? colorOf(cell.parentElement) : ''),
    );
    if (ground) {
      name(cell, 'cell', ground);
    }
  }
  for (const part of body.querySelectorAll<HTMLElement>(WORDS)) {
    const color = isClipboardWrapper(part) ? null : highlightOf(part);
    if (color && !part.querySelector(BLOCKS)) {
      const mark = part.ownerDocument.createElement('mark');
      name(mark, 'highlight', color);
      mark.append(...part.childNodes);
      part.append(mark);
    }
  }
}
