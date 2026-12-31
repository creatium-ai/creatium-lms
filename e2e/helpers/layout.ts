import { expect, type Locator, type Page } from '@playwright/test';

/** Fails when the document is wider than the viewport, i.e. the page scrolls sideways. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, 'document width vs viewport width').toBeLessThanOrEqual(clientWidth);
}

/** Fails when the space above something is not the space under it. */
export async function expectEvenSpace(above: Locator, middle: Locator, below: Locator) {
  const [top, own, bottom] = await Promise.all(
    [above, middle, below].map((one) => one.boundingBox()),
  );
  const over = own!.y - (top!.y + top!.height);
  const under = bottom!.y - (own!.y + own!.height);
  expect(Math.abs(over - under), `${over} px above and ${under} px under`).toBeLessThanOrEqual(1);
}

/** One stands wholly under the other, so neither covers words of the other. */
export async function expectBelow(above: Locator, below: Locator): Promise<void> {
  const [first, second] = await Promise.all([above.boundingBox(), below.boundingBox()]);
  expect(second!.y).toBeGreaterThanOrEqual(first!.y + first!.height);
}

/** Fails when the whole page does not fit the viewport's height. */
export async function expectNoVerticalScroll(page: Page): Promise<void> {
  const { scrollHeight, clientHeight } = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
  }));
  expect(scrollHeight, 'document height vs viewport height').toBeLessThanOrEqual(clientHeight);
}

const boxesOf = (all: readonly Locator[]) =>
  Promise.all(all.map(async (one) => (await one.boundingBox())!));

const isNear = (one: number, other: number): boolean => Math.abs(one - other) <= 1.5;

/** Fails unless these stand in one row, equally wide, from the left edge of `inside` to its right. */
export async function expectEqualSplit(inside: Locator, parts: readonly Locator[]): Promise<void> {
  const [outer] = await boxesOf([inside]);
  const boxes = await boxesOf(parts);
  const [first] = boxes;
  const last = boxes.at(-1)!;
  const shown = JSON.stringify({ outer, boxes });
  expect(
    boxes.every(({ y, width }) => isNear(y, first!.y) && isNear(width, first!.width)),
    `one top and one width: ${shown}`,
  ).toBe(true);
  expect(isNear(first!.x, outer!.x), `starts at the left edge: ${shown}`).toBe(true);
  expect(isNear(last.x + last.width, outer!.x + outer!.width), `ends at the right: ${shown}`).toBe(
    true,
  );
}

/** Fails unless each starts at the left edge of `inside`, under the one before. */
export async function expectRowEach(inside: Locator, rows: readonly Locator[]): Promise<void> {
  const [outer] = await boxesOf([inside]);
  const boxes = await boxesOf(rows);
  const shown = JSON.stringify({ outer, boxes });
  expect(
    boxes.every(({ x }) => isNear(x, outer!.x)),
    `at the left edge: ${shown}`,
  ).toBe(true);
  const isUnder = boxes.slice(1).every(({ y }, at) => y >= boxes[at]!.y + boxes[at]!.height);
  expect(isUnder, `each under the one before: ${shown}`).toBe(true);
}
