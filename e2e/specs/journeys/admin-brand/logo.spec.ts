import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import type { Persona } from '../../../mock-api/personas';
import {
  logoPreview,
  pickLogo,
  publishBrand,
  setColor,
  type LogoShape,
} from '../../../helpers/brand';
import { pickFile } from '../../../helpers/files';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

const LIGHT = 'rgb(253, 251, 247)';
const BLUE = '#1447C8';
const SHAPES = {
  wide: { width: 640, height: 200 },
  square: { width: 200, height: 200 },
  tall: { width: 100, height: 300 },
};
const MIXED = { ...SHAPES.wide, color: '#14213D', words: '#FFFFFF' };

const groundUnder = (logo: Locator): Promise<string> =>
  logo.evaluate((image) => getComputedStyle(image.parentElement as HTMLElement).backgroundColor);

/** The logo in the admin menu. */
const inMenu = (page: Page) => page.getByRole('link', { name: 'Admin home' }).locator('img');

const TILES: [string, LogoShape, 'light' | 'the menu’s own'][] = [
  ['a blue logo', { width: 300, height: 200, color: BLUE }, 'light'],
  ['a square black logo', { ...SHAPES.square, color: '#000000' }, 'light'],
  ['a wide white logo', { ...SHAPES.wide, color: '#FFFFFF' }, 'the menu’s own'],
  ['a dark mark with white words', MIXED, 'the menu’s own'],
];
for (const [name, shape, tile] of TILES) {
  test(`${name} is seen in the admin, in a menu that is blue`, async ({ page, signInAs }) => {
    await signInAs('it-admin');
    await page.goto('/admin/brand');
    await pickLogo(page, shape);
    await setColor(page, BLUE);
    await publishBrand(page);
    await page.reload();
    await atEverySize(page, async () => {
      for (const logo of [inMenu(page).first(), logoPreview(page)]) {
        await expect(logo).toBeVisible();
        const ground = expect.poll(() => groundUnder(logo));
        await (tile === 'light' ? ground.toBe(LIGHT) : ground.not.toBe(LIGHT));
      }
    });
  });
}

const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64"/></svg>';

const pickIcon = (page: Page): Promise<void> =>
  pickFile(
    page.locator('input[type=file][aria-label="Change Tab icon"]'),
    { name: 'icon.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(ICON) },
    page.locator('[data-kind="icon"] img[src^="data:"]'),
  );

test('a wide logo leaves the small square of the admin menu to the tab icon', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto('/admin/brand');
  await pickLogo(page, { ...SHAPES.wide, color: BLUE });
  await publishBrand(page);
  await page.reload();
  await atEverySize(page, async () => {
    await expect(inMenu(page).first()).toHaveAttribute('src', /logo-mark/);
  });
  await pickIcon(page);
  await publishBrand(page);
  await page.reload();
  await atEverySize(page, async () => {
    await expect(inMenu(page).first()).toHaveAttribute('src', /\/me\/icon\?v=/);
  });
});

test('the tab icon is in the admin menu before any script runs', async ({
  browser,
  baseURL,
  page,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'the menu is closed on a phone');
  await signInAs('it-admin');
  await page.goto('/admin/brand');
  await pickLogo(page, { ...SHAPES.wide, color: BLUE });
  await pickIcon(page);
  await publishBrand(page);
  const plain = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  const early = await plain.newPage();
  await early.goto('/admin');
  await expect(inMenu(early).first()).toHaveAttribute('src', /\/me\/icon\?v=/);
  await plain.close();
});

test('an icon that does not load never leaves the wide logo in the small square', async ({
  pageExpecting,
  signInAs,
}) => {
  const page = await pageExpecting([/ERR_FAILED/, /request failed: /]);
  await signInAs('it-admin');
  await page.goto('/admin/brand');
  await pickLogo(page, { ...SHAPES.wide, color: BLUE });
  await pickIcon(page);
  await publishBrand(page);
  await page.route(/\/me\/icon\?/, (route) => route.abort());
  await page.reload();
  await atEverySize(page, async () => {
    await expect(inMenu(page).first()).toHaveAttribute('src', /logo-mark/);
  });
});

test('the ways to change a logo of your own can be read', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto('/admin/brand');
  await pickLogo(page, { ...SHAPES.wide, color: BLUE });
  await page.getByRole('button', { name: 'Change Logo' }).click();
  const popup = page.getByRole('dialog', { name: 'Logo' });
  // This also checks the contrast of what is in sight.
  await atEverySize(page, async () => {
    await expect(popup.getByRole('button', { name: 'Upload a logo' })).toBeVisible();
    await expect(popup.getByRole('button', { name: /^Reset: / })).toBeVisible();
  });
});

/** The size a logo is drawn at, without a tile round it or the space that keeps its shape. */
const drawnSize = (logo: Locator) =>
  logo.evaluate((image: HTMLImageElement) => {
    const box = image.getBoundingClientRect();
    const style = getComputedStyle(image);
    const width = box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = box.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
    return { width: image.naturalWidth * scale, height: image.naturalHeight * scale };
  });

/** The menu is beside the logo on a wide screen, and at the foot of a phone. */
async function expectClearOfMenu(page: Page, logo: Locator): Promise<void> {
  const edges = (part: Locator) =>
    part.evaluate((e) => e.getBoundingClientRect().toJSON() as DOMRect);
  const own = await edges(logo);
  const menu = await edges(page.getByRole('navigation', { name: 'Main' }));
  expect(own.right <= menu.left || own.bottom <= menu.top, 'the logo is clear of the menu').toBe(
    true,
  );
}

for (const theme of ['Paper', 'Room']) {
  test(`a wide logo can be read by learners, and others stay as they were: ${theme}`, async ({
    page,
    signInAs,
  }) => {
    test.slow();
    for (const [shape, size] of Object.entries(SHAPES)) {
      await test.step(shape, async () => {
        await signInAs('it-admin');
        await page.goto('/admin/brand');
        await pickLogo(page, { ...size, color: BLUE });
        const chosen = page.getByRole('radio', { name: 'Paper' });
        if (theme === 'Room' && (await chosen.isChecked())) {
          await chosen.focus();
          await page.keyboard.press('ArrowRight');
        }
        await publishBrand(page);
        await signInAs('learner');
        await page.goto('/courses');
        const logo = page.locator('header img').first();
        await atEverySize(page, async () => {
          await expect(logo).toBeVisible();
          const drawn = await drawnSize(logo);
          if (shape === 'wide') {
            expect(drawn.width).toBeGreaterThan(95);
          } else {
            expect(drawn.height).toBeLessThanOrEqual(24);
          }
          await expectClearOfMenu(page, logo);
        });
      });
    }
  });
}

type SignInAs = (persona: Persona) => Promise<string>;

/** Publishes the logo for learners of the Room theme, and opens a page of theirs. */
async function inTheRoom(page: Page, signInAs: SignInAs, logo: LogoShape): Promise<Locator> {
  await signInAs('it-admin');
  await page.goto('/admin/brand');
  await pickLogo(page, logo);
  const paper = page.getByRole('radio', { name: 'Paper' });
  if (await paper.isChecked()) {
    await paper.focus();
    await page.keyboard.press('ArrowRight');
  }
  await expect(page.getByRole('radio', { name: 'Room' })).toBeChecked();
  await publishBrand(page);
  await signInAs('learner');
  await page.goto('/courses');
  return page.locator('header img').first();
}

/** How much of a logo lies outside the room its link has for it, where it is cut off. */
const cutOff = (logo: Locator): Promise<number> =>
  logo.evaluate((image) => {
    const link = image.parentElement as HTMLElement;
    const { left, right } = image.getBoundingClientRect();
    const room = link.getBoundingClientRect();
    const { paddingLeft, paddingRight } = getComputedStyle(link);
    const over = right - (room.right - parseFloat(paddingRight));
    return Math.max(over, room.left + parseFloat(paddingLeft) - left);
  });

for (const [ground, color] of [
  ['a light tile', '#14213D'],
  ['nothing', '#FFFFFF'],
]) {
  test(`a very wide logo is seen whole in the Room, with ${ground} under it`, async ({
    page,
    signInAs,
  }) => {
    test.slow();
    const logo = await inTheRoom(page, signInAs, { width: 800, height: 100, color });
    await atEverySize(page, async () => {
      await expect(logo).toBeVisible();
      await expect.poll(() => cutOff(logo), 'what is cut off, in px').toBeLessThanOrEqual(0.5);
      await expectClearOfMenu(page, logo);
    });
  });
}

const UNDER: [string, LogoShape, 'a light tile' | 'nothing'][] = [
  ['a dark logo', { ...SHAPES.wide, color: '#14213D' }, 'a light tile'],
  ['a white logo', { ...SHAPES.wide, color: '#FFFFFF' }, 'nothing'],
  ['a dark mark with white words', MIXED, 'nothing'],
];
for (const [name, shape, under] of UNDER) {
  test(`in the dark Room, ${name} has ${under} under it`, async ({ page, signInAs }) => {
    test.slow();
    const logo = await inTheRoom(page, signInAs, shape);
    await atEverySize(page, async () => {
      await expect(logo).toBeVisible();
      const ground = expect.poll(() =>
        logo.evaluate((image) => getComputedStyle(image).backgroundColor),
      );
      await (under === 'a light tile' ? ground.toBe(LIGHT) : ground.not.toBe(LIGHT));
      await expectClearOfMenu(page, logo);
    });
  });
}
