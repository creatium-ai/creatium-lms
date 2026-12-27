import type { Page } from '@playwright/test';

/** Left, top, width, height and corner. */
type Box = readonly number[];

/** What fills the parts that take a company's colors in a way of their own, as names of colors. */
const FILLS = {
  /** The large card goes from one main color to the other. */
  main: [['--teal-mid', '--teal']],
  gold: [['--gold'], ['--gold-soft'], ['--cream']],
  /** The dark panel of the Room. */
  glass: [['--panel']],
} as const;

interface Asked {
  fills: readonly (readonly string[])[];
  /** Where it lies on something of its own colors, which it is drawn with. */
  not: readonly (readonly string[])[];
  scale: number;
}

/** Runs in the page: the outermost parts with one of these fills, and photos when none is named. */
function boxesIn({ fills, not, scale }: Asked): Box[] {
  const probe = document.createElement('i');
  document.querySelector('main')?.append(probe);
  const colorsOf = (names: readonly string[]): string[] =>
    names.map((name) => {
      probe.style.background = `var(${name}, transparent)`;
      return getComputedStyle(probe).backgroundColor;
    });
  const [wanted, unwanted] = [fills, not].map((all) =>
    all.map(colorsOf).filter(([color]) => color !== 'rgba(0, 0, 0, 0)'),
  );
  probe.remove();
  const hasOne = (part: Element, all: string[][] = []): boolean => {
    const { backgroundColor, backgroundImage } = getComputedStyle(part);
    const fill = backgroundImage === 'none' ? backgroundColor : backgroundImage;
    return all.some((colors) => colors.every((color) => fill.includes(color)));
  };
  // A closed menu has its place on the page too.
  const all = [...document.querySelectorAll('body *')].filter((one) =>
    one.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
  );
  const found = all.filter((one) =>
    fills.length === 0 ? one.matches('main img') : hasOne(one, wanted),
  );
  const isInside = (one: Element): boolean =>
    all.some((other) => other !== one && other.contains(one) && hasOne(other, unwanted)) ||
    found.some((other) => other !== one && other.contains(one));
  return found
    .filter((one) => !isInside(one))
    .map((one) => {
      const { left, top, right, bottom, height } = one.getBoundingClientRect();
      const corner = Math.min(parseFloat(getComputedStyle(one).borderTopLeftRadius), height / 2);
      const [x = 0, y = 0, end = 0, foot = 0, round = 0] = [left, top, right, bottom, corner].map(
        (part) => Math.round(part * scale),
      );
      return [x, y, end - x, foot - y, round];
    })
    .filter(([, , width, height]) => width && height);
}

/** Where a home shows them, and its photos, in pixels of a picture `width` wide. */
export async function boxesOf(page: Page, width: number): Promise<Record<string, Box[]>> {
  const scale = width / (page.viewportSize()?.width ?? width);
  const boxes: Record<string, Box[]> = {
    photo: await page.evaluate(boxesIn, { fills: [], not: [], scale }),
  };
  for (const [part, fills] of Object.entries(FILLS)) {
    const not = part === 'main' ? [] : FILLS.main;
    boxes[part] = await page.evaluate(boxesIn, { fills, not, scale });
  }
  return boxes;
}
