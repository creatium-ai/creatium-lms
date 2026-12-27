import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';

const TOO_SMALL = /target-size/;
const LONG = 3000;

interface Drawn {
  /** How tall the page is, so how far a control can be scrolled. */
  page: number;
  /** The height of the control behind the bar: 15 px of its 40 px of width show beside the link. */
  tall: number;
  /** Something that lies over the control wherever it is scrolled to. */
  lid?: boolean;
}

/** A control that shows only a little beside a link, on a bar that stays at the bottom. */
async function draw(page: Page, { page: height, tall, lid }: Drawn): Promise<void> {
  await page.setViewportSize({ width: 600, height: 400 });
  await page.setContent(`<!doctype html><html lang="en"><title>A bar</title>
    <style>
      body { margin: 0 } main { position: relative; height: ${height}px }
      button { position: absolute; top: 352px; left: 20px; padding: 0; border: 0;
        width: 40px; height: ${tall}px; background: #000 }
      .lid { position: absolute; top: 352px; left: 0; width: 45px; height: 40px; background: #fff }
      .bar { position: sticky; top: 350px; height: 50px; pointer-events: none }
      a { display: block; width: 45px; height: 50px; pointer-events: auto; background: #fff;
        color: #000 }
    </style>
    <main><button aria-label="Add"></button>${lid ? '<div class="lid"></div>' : ''}
      <div class="bar"><a href="#top">Back</a></div></main></html>`);
}

test('a control behind a bar passes when a scroll brings it out', async ({ page }) => {
  await draw(page, { page: LONG, tall: 40 });
  await expectNoA11yViolations(page);
  expect(await page.evaluate(() => window.scrollY), 'the page stands where it stood').toBe(0);
});

test('one that no scroll brings out is still found', async ({ page }) => {
  await draw(page, { page: 400, tall: 40 });
  await expect(expectNoA11yViolations(page)).rejects.toThrow(TOO_SMALL);
});

test('so is one that something else covers in the open', async ({ page }) => {
  await draw(page, { page: LONG, tall: 40, lid: true });
  await expect(expectNoA11yViolations(page)).rejects.toThrow(TOO_SMALL);
});

test('and one that is too small once it is out', async ({ page }) => {
  await draw(page, { page: LONG, tall: 16 });
  await expect(expectNoA11yViolations(page)).rejects.toThrow(TOO_SMALL);
});
