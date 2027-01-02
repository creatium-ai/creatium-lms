import type AxeBuilder from '@axe-core/playwright';
import { test, type Page } from '@playwright/test';
import { contrast, over } from './contrast';
import { colorsIn, type Rgb } from './pixels';
import { nextView, scrollBack, scrolled, stateOf, toolsIn, type Words } from './words';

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

const hex = (color: Rgb): string =>
  `#${color.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`;

/** What is wrong with these words on the worst part of their ground, if anything. */
function faultOf({ selector, text, color, share, needed }: Words, ground: Rgb[]): string[] {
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

/** One picture for all the words that are in view together. */
async function faultsIn(page: Page, found: readonly Words[]): Promise<string[]> {
  const png = await page.screenshot({ style: NO_WORDS, scale: 'css' });
  const grounds = await colorsIn(
    page,
    png,
    found.flatMap(({ boxes }) => boxes),
    LETTER,
  );
  return found.flatMap((words) => faultOf(words, grounds.splice(0, words.boxes.length).flat()));
}

/** How each page looked when all its words could be read: the same is not measured again. */
const fine = new WeakMap<Page, string>();

/**
 * The words axe is not sure about because they stand on a layer, such as the glass of Room, that
 * are too weak to read. Their ground is measured in a picture of the window without its words: so
 * the glass, its blur, the photo behind it and every shadow count as they are seen, and the worst
 * part under the words decides. Glass alone over the lightest part of a photo would be a color
 * that nobody sees, since the blur mixes it with what is around.
 */
export async function unreadableOnLayers(page: Page, incomplete: Unsure): Promise<string[]> {
  let left = onLayers(incomplete);
  const state = left.length > 0 ? await page.evaluate(stateOf) : undefined;
  if (state === undefined || fine.get(page) === state) {
    return [];
  }
  const stood = await page.evaluateHandle(scrolled);
  const tools = await toolsIn(page);
  const faults: string[] = [];
  while (left.length > 0) {
    const { found, hidden } = await page.evaluate(nextView, [tools, left] as const);
    hidden.forEach(note);
    if (found.length > 0) {
      faults.push(...(await faultsIn(page, found)));
    }
    const done = new Set([...hidden, ...found.map(({ selector }) => selector)]);
    left = left.filter((selector) => !done.has(selector));
  }
  await stood.evaluate(scrollBack);
  if (faults.length === 0) {
    fine.set(page, state);
  }
  return faults;
}
