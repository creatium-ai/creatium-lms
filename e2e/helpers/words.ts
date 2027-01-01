import type { Box, Rgb } from './pixels';

/** How words are drawn: their color, how much of it is there, and the contrast WCAG AA asks. */
export interface Look {
  text: string;
  color: Rgb;
  share: number;
  needed: number;
}

/** Where the lines of some words stand, and how large the window is. */
export interface Place {
  boxes: Box[];
  width: number;
  height: number;
}

// These run in the page, on what one selector finds, so each has all it needs inside.

export function lookOf([words]: Element[]): Look | null {
  if (words === undefined) {
    return null;
  }
  const style = getComputedStyle(words);
  const isSvg = words instanceof SVGElement;
  const dot = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
  const context = dot.getContext('2d') as CanvasRenderingContext2D;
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
export function placeOf([words]: Element[]): Place {
  // The letters leave this share of a line free, above and below.
  const FREE = 0.15;
  const range = document.createRange();
  const lines = [...(words?.childNodes ?? [])]
    .filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
    .flatMap((node) => {
      range.selectNodeContents(node);
      return [...range.getClientRects()];
    });
  const cuts: DOMRect[] = [];
  for (let part: Element | null = words ?? null; part !== null; part = part.parentElement) {
    if (getComputedStyle(part).overflow !== 'visible') {
      cuts.push(part.getBoundingClientRect());
    }
  }
  const boxes = (lines.length > 0 || !words ? lines : [words.getBoundingClientRect()])
    .map(({ left, right, top, bottom, height }) => {
      const x = Math.max(left, ...cuts.map((cut) => cut.left));
      const y = Math.max(top + height * FREE, ...cuts.map((cut) => cut.top));
      const end = Math.min(right, ...cuts.map((cut) => cut.right));
      const foot = Math.min(bottom - height * FREE, ...cuts.map((cut) => cut.bottom));
      return { x, y, width: end - x, height: foot - y };
    })
    .filter(({ width, height }) => width >= 1 && height >= 1);
  return { boxes, width: window.innerWidth, height: window.innerHeight };
}

/** Whether something else with a color of its own lies over them, such as a bar or a dialog. */
export function isCovered([words]: Element[], boxes: readonly Box[]): boolean {
  const paints = (part: Element) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(part);
    const isClear = backgroundColor === 'rgba(0, 0, 0, 0)' && backgroundImage === 'none';
    return !isClear || part.matches('img, video, canvas, iframe');
  };
  return boxes.some(({ x, y, width, height }) => {
    let front = document.elementFromPoint(x + width / 2, y + height / 2);
    while (front !== null && words !== undefined && !front.contains(words)) {
      if (!words.contains(front) && paints(front)) {
        return true;
      }
      front = front.parentElement;
    }
    return false;
  });
}

/** Where everything that scrolls stands now. */
export const scrolled = () =>
  [...document.querySelectorAll('*')]
    .filter((box) => box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth)
    .map((box) => ({ box, left: box.scrollLeft, top: box.scrollTop }));

export const scrollBack = (all: ReturnType<typeof scrolled>): void =>
  all.forEach(({ box, left, top }) => box.scrollTo({ left, top, behavior: 'instant' }));
