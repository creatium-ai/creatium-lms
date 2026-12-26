import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';

const TOO_SMALL = 'target-size';
const SMALL = 'width:16px;height:16px;padding:0;border:0;display:block';
const PAIR = `<button style="${SMALL}" aria-label="One"></button><button style="${SMALL}" aria-label="Two"></button>`;

/** What each layer holds: the page, the dialog over its scrim, and a menu over both that scrolls. */
interface Layers {
  page?: string;
  dialog?: string;
  menu?: string;
  scrim?: string;
}

const menuOf = (held: string): string => `<div id="menu" tabindex="0" role="group" aria-label="Menu"
  style="position:fixed;top:300px;left:40px;height:60px;width:200px;overflow:auto;z-index:4;background:#fff">
  <div style="height:124px"></div>${held}<div style="height:200px"></div></div>`;

async function show(page: Page, layers: Layers): Promise<void> {
  const { dialog = '', scrim = 'display:block' } = layers;
  const menu = layers.menu ? menuOf(layers.menu) : '';
  await page.setViewportSize({ width: 320, height: 640 });
  await page.setContent(`<!doctype html><html lang="en"><head><title>Layers</title>
    <meta name="viewport" content="width=device-width"></head>
    <body style="margin:0"><main style="padding-top:192px">${layers.page ?? '<p>Page</p>'}</main>
    <div style="position:fixed;inset:0;z-index:2;${scrim}">
      <div data-overlay-scrim style="position:absolute;inset:0;background:#0005"></div>
      <div role="dialog" aria-modal="true" aria-label="Dialog"
        style="position:absolute;inset:200px 0 0;background:#fff">${dialog}<p>Dialog</p></div>
    </div>
    ${menu}</body></html>`);
}

test('a control behind a bar of the page is no finding, with or without a dialog', async ({
  page,
}) => {
  // The bar's button hides most of the control. Scrolling brings it out, but not from under a scrim.
  const bar = `<div style="position:sticky;bottom:0;width:109px">
    <button style="height:48px;width:109px;border:0">Back</button></div>`;
  const control = '<button style="height:40px;width:128px;border:0;display:block">New</button>';
  const behindBar = `<div style="height:404px"></div>${control}<div style="height:900px"></div>${bar}`;
  await show(page, { page: behindBar, scrim: 'visibility:hidden' });
  await expectNoA11yViolations(page);
  await show(page, { page: behindBar });
  await expectNoA11yViolations(page);
});

test('small controls in a menu over the dialog are found, scrolled to or not', async ({ page }) => {
  await show(page, { menu: PAIR });
  await expect(expectNoA11yViolations(page)).rejects.toThrow(TOO_SMALL);
  await page.locator('#menu').evaluate((menu) => menu.scrollTo(0, 100));
  await expect(expectNoA11yViolations(page)).rejects.toThrow(TOO_SMALL);
});

test('small controls in the dialog are found', async ({ page }) => {
  await show(page, { dialog: PAIR });
  await expect(expectNoA11yViolations(page)).rejects.toThrow(TOO_SMALL);
});

test('small controls of the page are found while the dialog is hidden', async ({ page }) => {
  await show(page, { page: PAIR, scrim: 'visibility:hidden' });
  await expect(expectNoA11yViolations(page)).rejects.toThrow(TOO_SMALL);
});
