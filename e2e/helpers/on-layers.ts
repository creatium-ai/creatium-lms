import type AxeBuilder from '@axe-core/playwright';
import { test, type Page } from '@playwright/test';
import { contrast, over } from './contrast';
import { colorsIn, type Box, type Rgb } from './pixels';
import { isCovered, lookOf, placeOf, scrollBack, scrolled, type Place } from './words';

type Unsure = Awaited<ReturnType<AxeBuilder['analyze']>>['incomplete'];

/** The window as it is, only without its words. Their shadows stay: those help to read them. */
const NO_WORDS = `*, *::before, *::after {
  transition: none !important;
  -webkit-text-fill-color: transparent !important;
  text-decoration-color: transparent !important;
}
svg text { fill: transparent !important; }`;
/** About as wide as a letter, so a thin line in the ground is no ground of its own. */
const LETTER = 8;

/** What axe cannot tell, because a `::before` or `::after` with a color lies around the words. */
function onLayers(incomplete: Unsure): string[] {
  const nodes = incomplete
    .filter(({ id }) => id === 'color-contrast')
    .flatMap((rule) => rule.nodes);
  return nodes
    .filter(({ any }) => any.some(({ data }) => data?.messageKey === 'pseudoContent'))
    .map(({ target }) => target.flat().join(' '));
}

const isIn = ({ width, height }: Place, box: Box): boolean =>
  box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height;

/** The part of each line that the window shows. */
const shown = (place: Place): Box[] =>
  place.boxes
    .map((box) => {
      const [x, y] = [Math.max(box.x, 0), Math.max(box.y, 0)];
      const width = Math.min(box.x + box.width, place.width) - x;
      return { x, y, width, height: Math.min(box.y + box.height, place.height) - y };
    })
    .filter(({ width, height }) => width >= 1 && height >= 1);

interface Found {
  selector: string;
  boxes: Box[];
}

/** Brings the first words to the middle. Gives those, and all others wholly in plain view then. */
async function inPlainView(page: Page, selectors: readonly string[]): Promise<Found[]> {
  const [first = ''] = selectors;
  await page
    .locator(first)
    .evaluateAll(([words]) => words?.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const found: Found[] = [];
  for (const selector of selectors) {
    const words = page.locator(selector);
    const place = await words.evaluateAll(placeOf);
    const boxes = shown(place);
    const isWhole = selector === first || place.boxes.every((box) => isIn(place, box));
    if (boxes.length > 0 && isWhole && !(await words.evaluateAll(isCovered, boxes))) {
      found.push({ selector, boxes });
    }
  }
  return found;
}

const hex = (color: Rgb): string =>
  `#${color.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`;

/** What is wrong with these words on the worst part of their ground, if anything. */
async function faultOf(page: Page, selector: string, ground: Rgb[]): Promise<string[]> {
  const look = await page.locator(selector).evaluateAll(lookOf);
  if (look === null) {
    return [];
  }
  const { text, color, share, needed } = look;
  const [worst] = ground
    .map((behind) => ({ behind, ratio: contrast(over(color, share, behind), behind) }))
    .sort((one, other) => one.ratio - other.ratio);
  if (worst === undefined || worst.ratio >= needed) {
    return [];
  }
  const colors = `${hex(over(color, share, worst.behind))} on ${hex(worst.behind)}`;
  const ratio = (Math.floor(worst.ratio * 100) / 100).toFixed(2);
  return [`color-contrast: "${text}" has ${ratio} of ${needed} (${colors}) at ${selector}`];
}

/** In the report of the test, so nothing is left out without a word. */
function note(selector: string): void {
  const description = `Out of sight or under something else: ${selector}`;
  test.info().annotations.push({ type: 'contrast not measured', description });
}

/**
 * The words axe is not sure about because they stand on a layer, such as the glass of Room, that
 * are too weak to read. Their ground is measured in a picture of the window without its words: so
 * the glass, its blur, the photo behind it and every shadow count as they are seen, and the worst
 * part under the words decides. Glass alone over the lightest part of a photo would be a color
 * that nobody sees, since the blur mixes it with what is around.
 */
export async function unreadableOnLayers(page: Page, incomplete: Unsure): Promise<string[]> {
  let left = onLayers(incomplete);
  const stood = await page.evaluateHandle(scrolled);
  const faults: string[] = [];
  while (left.length > 0) {
    const found = await inPlainView(page, left);
    const [first = ''] = left;
    if (!found.some(({ selector }) => selector === first)) {
      note(first);
    }
    const png = await page.screenshot({ style: NO_WORDS, scale: 'css' });
    const boxes = found.flatMap((words) => words.boxes);
    // All at once: the picture is large, and is read once this way.
    const grounds = await colorsIn(page, png, boxes, LETTER);
    for (const words of found) {
      const ground = grounds.splice(0, words.boxes.length).flat();
      faults.push(...(await faultOf(page, words.selector, ground)));
    }
    const done = new Set([first, ...found.map(({ selector }) => selector)]);
    left = left.filter((selector) => !done.has(selector));
  }
  await stood.evaluate(scrollBack);
  return faults;
}
