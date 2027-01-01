import type { PageColor } from '@open-lms/contracts';
import { wordColorOf } from './paste-colors';
import { sizeOf, stepOf } from './paste-size';

/** How the words of a part look. A part takes it from the one around it, as in a browser. */
interface Look {
  color: PageColor | null;
  size: number;
  /** A heading and raised words have a size of their own. */
  isSized: boolean;
  /** A link has the color of the page's links, and code has one look. */
  isColored: boolean;
  isCode: boolean;
}

interface Words {
  text: ChildNode;
  look: Look;
}

const START: Look = { color: null, size: 16, isSized: true, isColored: true, isCode: false };
const HEADING = /^H[1-6]$/;
const OFF_LINE = /^(?:SUB|SUP)$/;
const CODE = /^(?:CODE|PRE)$/;
const OFF = new Set(['sub', 'super']);

function colorOf(part: HTMLElement, { color }: Look): PageColor | null {
  const said = part.style.color || (part.getAttribute('color') ?? '');
  return said && said !== 'inherit' ? wordColorOf(said) : color;
}

function lookOf(part: HTMLElement, around: Look): Look {
  const isOff = OFF_LINE.test(part.tagName) || OFF.has(part.style.verticalAlign);
  return {
    color: colorOf(part, around),
    size: sizeOf(part, around.size),
    isSized: around.isSized && !isOff && !HEADING.test(part.tagName),
    isColored: around.isColored && part.tagName !== 'A',
    isCode: around.isCode || CODE.test(part.tagName),
  };
}

/** Every text of the page with its look. A part always comes after the one it is in. */
function wordsOf(body: HTMLElement): Words[] {
  const looks = new Map<Element | null, Look>();
  const words: Words[] = [];
  for (const part of [body, ...body.querySelectorAll<HTMLElement>('*')]) {
    const look = lookOf(part, looks.get(part.parentElement) ?? START);
    looks.set(part, look);
    for (const text of part.childNodes) {
      if (text.nodeType === Node.TEXT_NODE && text.textContent?.trim()) {
        words.push({ text, look });
      }
    }
  }
  return words;
}

/** Larger words are a title, also where a short page has more letters in it than under it. */
const MOST_USUAL = 20;

/** The size that most of the letters have. */
function usualOf(words: readonly Words[]): number {
  const letters = new Map<number, number>();
  for (const { text, look } of words) {
    if (look.isSized) {
      const size = Math.round(look.size * 10) / 10;
      letters.set(size, (letters.get(size) ?? 0) + (text.textContent?.length ?? 0));
    }
  }
  const sizes = [...letters].sort(([, a], [, b]) => b - a).map(([size]) => size);
  return sizes.find((size) => size <= MOST_USUAL) ?? sizes[0] ?? START.size;
}

function wrap(text: ChildNode, name: 'size' | 'color', value: string): void {
  const around = (text.ownerDocument as Document).createElement('span');
  around.dataset[name] = value;
  if (name === 'color') {
    around.dataset['pageColor'] = value;
  }
  text.replaceWith(around);
  around.append(text);
}

/** The color and the size of words, said the way a page of ours says them. */
export function wordLooks(body: HTMLElement): void {
  const words = wordsOf(body);
  const usual = usualOf(words);
  for (const { text, look } of words) {
    if (look.isCode) {
      continue;
    }
    const step = look.isSized ? stepOf(look.size, usual) : null;
    if (step) {
      wrap(text, 'size', step);
    }
    if (look.isColored && look.color) {
      wrap(text, 'color', look.color);
    }
  }
}
