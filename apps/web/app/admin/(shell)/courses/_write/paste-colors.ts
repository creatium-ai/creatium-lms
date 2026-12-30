import type { PageColor } from '@open-lms/contracts';

/**
 * What another program has colored, in the colors a page has of its own. So a paste keeps what was
 * marked, and the page keeps to the look of the company. The color of words is left out.
 */

/** Named by Word, which has these for its highlights. A browser writes any other as numbers. */
const NAMED: Readonly<Record<string, readonly [number, number, number]>> = {
  yellow: [255, 255, 0],
  lime: [0, 255, 0],
  aqua: [0, 255, 255],
  cyan: [0, 255, 255],
  fuchsia: [255, 0, 255],
  magenta: [255, 0, 255],
  red: [255, 0, 0],
  silver: [192, 192, 192],
  lightgrey: [211, 211, 211],
};

function partsOf(color: string): readonly number[] | null {
  const hex = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
  if (hex) {
    return hex.slice(1).map((part) => parseInt(part, 16));
  }
  const parts = /^rgba?\(([^)]+)\)$/i
    .exec(color)?.[1]
    ?.split(/[\s,/]+/)
    .map(Number);
  if (!parts) {
    return NAMED[color] ?? null;
  }
  // One that lets through what is under it is no color of its own.
  return parts[3] === 0 ? null : parts.slice(0, 3);
}

/** The softest colors of Google Docs are this close to gray. The grays of most pages are closer. */
const COLORFUL = 15;
const PALE = 245;
const DARK = 60;

/** Null for white and black as well: they are the sheet of a light page and of a dark one. */
function groundOf(color: string): 'colorful' | 'gray' | null {
  const parts = partsOf(color.trim().toLowerCase());
  if (!parts || parts.some(Number.isNaN)) {
    return null;
  }
  const [least, most] = [Math.min(...parts), Math.max(...parts)];
  if (least > PALE || most < DARK) {
    return null;
  }
  return most - least >= COLORFUL ? 'colorful' : 'gray';
}

const colorOf = (part: HTMLElement): string =>
  part.style.backgroundColor || (part.getAttribute('bgcolor') ?? '');

function name(part: HTMLElement, kind: 'highlight' | 'cell', color: PageColor): void {
  part.dataset[kind] = color;
  part.dataset['pageColor'] = color;
}

const BLOCKS = 'p, div, ul, ol, table, h1, h2, h3, h4, h5, h6, pre, blockquote';

// Chrome adds the page background to the inline wrapper around a single-line selection.
const isClipboardWrapper = (part: HTMLElement): boolean =>
  part.tagName === 'SPAN' &&
  part.style.display === 'inline' &&
  part.style.getPropertyPriority('display') === 'important' &&
  part.style.cssFloat === 'none';

export function pageColors(body: HTMLElement): void {
  // What comes from a page of ours says its colors itself.
  if (body.querySelector('[data-pm-slice]')) {
    return;
  }
  for (const cell of body.querySelectorAll<HTMLElement>('td, th')) {
    const ground = groundOf(colorOf(cell));
    if (ground) {
      name(cell, 'cell', ground === 'gray' ? 'gray' : 'main');
    }
  }
  for (const part of body.querySelectorAll<HTMLElement>('span, font, mark')) {
    if (isClipboardWrapper(part)) {
      continue;
    }
    const isMarked = part.tagName === 'MARK' || groundOf(colorOf(part)) === 'colorful';
    if (isMarked && !part.querySelector(BLOCKS)) {
      const mark = part.ownerDocument.createElement('mark');
      name(mark, 'highlight', 'accent');
      mark.append(...part.childNodes);
      part.append(mark);
    }
  }
}
