import type { JSHandle, Page } from '@playwright/test';
import type { Box, Rgb } from './pixels';

/** How words are drawn: their color, how much of it is there, and the contrast WCAG AA asks. */
export interface Look {
  text: string;
  color: Rgb;
  share: number;
  needed: number;
}

/** Words in plain view: how they are drawn, and where each line of them stands. */
export interface Words extends Look {
  selector: string;
  boxes: Box[];
}

export interface View {
  found: Words[];
  /** Those before the first one found, which no scrolling brings into plain view. */
  hidden: string[];
}

// All of these run in the page, so each has what it needs inside, or gets it in `tools`.

function lookOf(words: Element): Look {
  const style = getComputedStyle(words);
  const isSvg = words instanceof SVGElement;
  const dot = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
  const context = dot.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  context.fillStyle = isSvg ? style.fill : style.getPropertyValue('-webkit-text-fill-color');
  context.fillRect(0, 0, 1, 1);
  const drawn = [...context.getImageData(0, 0, 1, 1).data];
  const [r, g, b, alpha] = drawn as [number, number, number, number];
  let share = alpha / 255;
  for (let part: Element | null = words; part !== null; part = part.parentElement) {
    share *= Number(getComputedStyle(part).opacity);
  }
  const size = Number.parseFloat(style.fontSize);
  // 18 pt, or 14 pt in bold.
  const isLarge = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
  const text = (words.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  return { text, color: [r, g, b], share, needed: isLarge ? 3 : 4.5 };
}

/** The lines of the words, without what a box around them cuts off. */
function linesOf(words: Element): Box[] {
  // The letters leave this share of a line free, above and below.
  const FREE = 0.15;
  const range = document.createRange();
  const lines = [...words.childNodes]
    .filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
    .flatMap((node) => {
      range.selectNodeContents(node);
      return [...range.getClientRects()];
    });
  const cuts: DOMRect[] = [];
  for (let part: Element | null = words; part !== null; part = part.parentElement) {
    if (getComputedStyle(part).overflow !== 'visible') {
      cuts.push(part.getBoundingClientRect());
    }
  }
  return (lines.length > 0 ? lines : [words.getBoundingClientRect()])
    .map(({ left, right, top, bottom, height }) => {
      const x = Math.max(left, ...cuts.map((cut) => cut.left));
      const y = Math.max(top + height * FREE, ...cuts.map((cut) => cut.top));
      const end = Math.min(right, ...cuts.map((cut) => cut.right));
      const foot = Math.min(bottom - height * FREE, ...cuts.map((cut) => cut.bottom));
      return { x, y, width: end - x, height: foot - y };
    })
    .filter(({ width, height }) => width >= 1 && height >= 1);
}

/** The lines when the window shows all of them, or else the part of them that it shows. */
function inWindow(lines: readonly Box[], isPartFine: boolean): Box[] {
  const shown = lines
    .map((line) => {
      const [x, y] = [Math.max(line.x, 0), Math.max(line.y, 0)];
      const width = Math.min(line.x + line.width, window.innerWidth) - x;
      const height = Math.min(line.y + line.height, window.innerHeight) - y;
      return { x, y, width, height };
    })
    .filter(({ width, height }) => width >= 1 && height >= 1);
  const size = (boxes: readonly Box[]) =>
    boxes.reduce((sum, box) => sum + box.width * box.height, 0);
  return isPartFine || size(lines) - size(shown) < 1 ? shown : [];
}

/** Whether something else with a color of its own lies over a part, such as a bar or a dialog. */
function isCovered(words: Element, boxes: readonly Box[]): boolean {
  const paints = (part: Element) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(part);
    const isClear = backgroundColor === 'rgba(0, 0, 0, 0)' && backgroundImage === 'none';
    return !isClear || part.matches('img, video, canvas, iframe');
  };
  // The corners as well: a bar may cover only the foot of a line.
  const points = boxes.flatMap(({ x, y, width, height }) => [
    [x + width / 2, y + height / 2] as const,
    ...[x + 0.5, x + width - 0.5].flatMap((across) =>
      [y + 0.5, y + height - 0.5].map((down) => [across, down] as const),
    ),
  ]);
  return points.some(([across, down]) => {
    let front = document.elementFromPoint(across, down);
    while (front !== null && !front.contains(words)) {
      if (!words.contains(front) && paints(front)) {
        return true;
      }
      front = front.parentElement;
    }
    return false;
  });
}

const TOOLS = { lookOf, linesOf, inWindow, isCovered };
type Tools = typeof TOOLS;

/** The functions above, in the page, where one of them may call another. */
export const toolsIn = (page: Page): Promise<JSHandle<Tools>> => {
  const all = Object.entries(TOOLS).map(([name, tool]) => `${name}: ${String(tool)}`);
  return page.evaluateHandle<Tools>(`({ ${all.join(', ')} })`);
};

/**
 * All words that can be seen whole from one place, in one go: a round trip for each of a hundred
 * words, or a picture, takes longer than a test has. It scrolls only when the next is not in view.
 */
export function nextView([tools, selectors]: readonly [Tools, readonly string[]]): View {
  const seen = (selector: string, isPartFine: boolean): Words[] => {
    const words = document.querySelector(selector);
    const boxes = words === null ? [] : tools.inWindow(tools.linesOf(words), isPartFine);
    return words === null || boxes.length === 0 || tools.isCovered(words, boxes)
      ? []
      : [{ ...tools.lookOf(words), selector, boxes }];
  };
  for (const [at, selector] of selectors.entries()) {
    // At the top most others fit below it. Where a bar lies there, the middle is free.
    for (const block of ['start', 'center'] as const) {
      if (seen(selector, false).length === 0) {
        document.querySelector(selector)?.scrollIntoView({ block, behavior: 'instant' });
      }
    }
    const first = seen(selector, true);
    if (first.length > 0) {
      const others = selectors.slice(at + 1).flatMap((other) => seen(other, false));
      return { found: [...first, ...others], hidden: selectors.slice(0, at) };
    }
  }
  return { found: [], hidden: [...selectors] };
}

/** Where everything that scrolls stands now. */
export const scrolled = () =>
  [...document.querySelectorAll('*')]
    .filter((box) => box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth)
    .map((box) => ({ box, left: box.scrollLeft, top: box.scrollTop }));

export const scrollBack = (all: ReturnType<typeof scrolled>): void =>
  all.forEach(({ box, left, top }) => box.scrollTo({ left, top, behavior: 'instant' }));

/** All that decides how the page looks: when it is the same, so is every color in it. */
export const stateOf = (): string => {
  const { innerWidth, innerHeight, scrollX, scrollY, location } = window;
  const place = [location.href, innerWidth, innerHeight, scrollX, scrollY];
  return [...place, document.documentElement.outerHTML].join(' ');
};
