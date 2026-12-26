import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { expectNoSeriousViolations } from './helpers/diagnostics';
import { exampleSet, openGroup } from './helpers/playground';

const CHARTS = ['ChartFrame', 'LineChartCard', 'BarChartCard'];
const WIDTHS = { desktop: { width: 1280, height: 800 }, phone: { width: 360, height: 800 } };
/** Give or take a rounded pixel. */
const ROUNDED = 1;

/** The names along the axes that stick out of the card, so that a part of them is cut off. */
const cutOffLabels = (card: Locator): Promise<string[]> =>
  card.evaluate((box) => {
    const { left, right, top, bottom } = box.getBoundingClientRect();
    return Array.from(box.querySelectorAll('svg text'))
      .filter((text) => {
        const at = text.getBoundingClientRect();
        return at.left < left || at.right > right || at.top < top || at.bottom > bottom;
      })
      .map((text) => text.textContent ?? '');
  });

/** For each column, how far the end of each number is from the end of its heading. */
const besideHeading = (table: Locator): Promise<number[]> =>
  table.evaluate((all) => {
    const endOf = (cell: Element | undefined): number => {
      const words = document.createRange();
      words.selectNodeContents(cell ?? all);
      return words.getBoundingClientRect().right;
    };
    const rows = Array.from(all.querySelectorAll('tr'), (row) => Array.from(row.children));
    const [heads = [], ...lines] = rows;
    return lines.flatMap((cells) =>
      cells.slice(1).map((cell, i) => Math.abs(endOf(cell) - endOf(heads[i + 1]))),
    );
  });

async function expectWhole(card: Locator): Promise<void> {
  const title = await card.getByRole('heading').innerText();
  await card.scrollIntoViewIfNeeded();
  await expect.poll(() => cutOffLabels(card), `${title}: labels cut off`).toEqual([]);

  await card.getByRole('button', { name: 'Show data' }).click();
  const table = card.getByRole('table', { name: title });
  await expect(table).toBeVisible();
  const away = Math.max(...(await besideHeading(table)));
  expect(away, `${title}: a number away from its heading`).toBeLessThanOrEqual(ROUNDED);
  const hidden = await card.evaluate((box) => box.scrollWidth - box.clientWidth);
  expect(hidden, `${title}: what the card hides`).toBeLessThanOrEqual(ROUNDED);
}

for (const chart of CHARTS) {
  test(`${chart}: no label is cut off, and numbers stand under their headings`, async ({
    page,
    isMobile,
  }) => {
    await page.setViewportSize(isMobile ? WIDTHS.phone : WIDTHS.desktop);
    await openGroup(page, 'Data');
    // Only a chart with something to show has the button.
    const cards = exampleSet(page, chart)
      .locator('[data-chart-frame]')
      .filter({ has: page.locator('button[aria-expanded]') });
    const count = await cards.count();
    expect(count).toBeGreaterThan(0);
    for (let place = 0; place < count; place += 1) {
      await expectWhole(cards.nth(place));
    }
    await expectNoSeriousViolations(page, '[data-chart-frame]');
  });
}
