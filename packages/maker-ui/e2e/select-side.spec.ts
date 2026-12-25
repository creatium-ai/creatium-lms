import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { exampleCard, openGroup } from './helpers/playground';

const GAP = 6;
const MARGIN = 8;
/** What every list was taken to be, however short it is. A list with a search still is. */
const LIMIT = 390;
const HEIGHTS = [500, 640, 760, 900] as const;
/** Where in the window the field stands, as a part of its height. */
const PLACES = [0.3, 0.45, 0.55, 0.65, 0.8] as const;

const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  expect(box).not.toBeNull();
  return box!;
};

/** Brings the field to that part of the window, with room to scroll on both sides. */
const place = (field: Locator, part: number): Promise<void> =>
  field.evaluate((el, at) => {
    document.body.style.paddingBlock = '100vh';
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top - window.innerHeight * at, behavior: 'instant' });
  }, part);

interface Opened {
  side: 'below' | 'above';
  tall: number;
  below: number;
  above: number;
}

async function openAt(page: Page, field: Locator, paper: Locator, part: number): Promise<Opened> {
  await place(field, part);
  const at = await boxOf(field);
  await field.click();
  await expect(paper).toBeVisible();
  // The list drops in; what counts is where it comes to rest.
  await paper.evaluate((el) => Promise.all(el.getAnimations().map((move) => move.finished)));
  const list = await boxOf(paper);
  const window = page.viewportSize()!.height;
  expect(list.y).toBeGreaterThanOrEqual(0);
  expect(list.y + list.height).toBeLessThanOrEqual(window);
  await page.keyboard.press('Escape');
  await expect(paper).toBeHidden();
  return {
    side: list.y > at.y ? 'below' : 'above',
    tall: list.height,
    below: window - (at.y + at.height) - GAP - MARGIN,
    above: at.y - GAP - MARGIN,
  };
}

/** The side for something that tall: below if it fits there, else where there is more room. */
const sideFor = (tall: number, { below, above }: Opened): Opened['side'] =>
  below >= tall || below >= above ? 'below' : 'above';

const cramped = ({ below, above }: Opened): boolean => Math.max(below, above) < 200;

test.beforeEach(async ({ page }) => {
  // Each opens the list in many places, which takes a busy machine a while.
  test.slow();
  await openGroup(page, 'Selects');
});

test('a short list opens below wherever it fits there, and as before everywhere else', async ({
  page,
}) => {
  const field = exampleCard(page, 'Select', 'Placeholder').getByRole('combobox');
  const paper = page.getByRole('listbox', { name: 'Role' }).locator('..');
  const width = page.viewportSize()!.width;
  let changed = 0;
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width, height });
    for (const part of PLACES) {
      const seen = await openAt(page, field, paper, part);
      const before = sideFor(LIMIT, seen);
      const said = `${height}px, field at ${part}: ${JSON.stringify(seen)}`;
      expect(seen.side, said).toBe(sideFor(seen.tall, seen));
      changed += seen.side === before ? 0 : 1;
      if (seen.side !== before) {
        expect(seen, said).toMatchObject({ side: 'below' });
        expect(seen.below, said).toBeGreaterThanOrEqual(seen.tall);
      }
    }
  }
  expect(changed).toBeGreaterThan(0);
});

test('a list with a search opens on the side it always did', async ({ page }) => {
  const field = exampleCard(page, 'SearchSelect', 'Placeholder').getByRole('button');
  const paper = page.getByRole('listbox').locator('xpath=ancestor::*[@data-motion][1]');
  const width = page.viewportSize()!.width;
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width, height });
    for (const part of PLACES) {
      const seen = await openAt(page, field, paper, part);
      if (!cramped(seen)) {
        expect(seen.side, `${height}px, field at ${part}`).toBe(sideFor(LIMIT, seen));
      }
    }
  }
});

test('the list is in its place from the first frame it is drawn in', async ({ page }) => {
  const field = exampleCard(page, 'Select', 'Placeholder').getByRole('combobox');
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 760 });
  for (const part of PLACES) {
    await place(field, part);
    const tops = page.evaluate(
      () =>
        new Promise<number[]>((resolve) => {
          const seen: number[] = [];
          const look = (): void => {
            const list = document.querySelector<HTMLElement>('[role="listbox"]');
            // The wrapper that is placed: the paper inside it moves 4px as it drops in.
            const placed = list?.closest('[role="presentation"]');
            if (placed) {
              seen.push(Math.round(placed.getBoundingClientRect().top));
            }
            if (seen.length < 20) {
              requestAnimationFrame(look);
            } else {
              resolve(seen);
            }
          };
          requestAnimationFrame(look);
        }),
    );
    await field.click();
    expect(new Set(await tops).size, `field at ${part}`).toBe(1);
    await page.keyboard.press('Escape');
  }
});
