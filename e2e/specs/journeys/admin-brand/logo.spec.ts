import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { pickLogo, publishBrand, setColor, type LogoShape } from '../../../helpers/brand';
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

const groundUnder = (logo: Locator): Promise<string> =>
  logo.evaluate((image) => getComputedStyle(image.parentElement as HTMLElement).backgroundColor);

/** The logo in the menu, and beside its name on the Brand page. */
const inMenu = (page: Page) => page.getByRole('link', { name: 'Admin home' }).locator('img');
const inRow = (page: Page) => page.locator('[data-kind="logo"] img');

const TILES: [string, LogoShape, 'light' | 'the menu’s own'][] = [
  ['a wide blue logo', { ...SHAPES.wide, color: BLUE }, 'light'],
  ['a square black logo', { ...SHAPES.square, color: '#000000' }, 'light'],
  ['a wide white logo', { ...SHAPES.wide, color: '#FFFFFF' }, 'the menu’s own'],
];
for (const [name, shape, tile] of TILES) {
  test(`${name} is seen in the admin, in a menu of its own color`, async ({ page, signInAs }) => {
    await signInAs('it-admin');
    await page.goto('/admin/brand');
    await pickLogo(page, shape);
    if (shape.color === BLUE) {
      await setColor(page, BLUE);
    }
    await publishBrand(page);
    await page.reload();
    await atEverySize(page, async () => {
      for (const logo of [inMenu(page).first(), inRow(page)]) {
        await expect(logo).toBeVisible();
        const ground = expect.poll(() => groundUnder(logo));
        await (tile === 'light' ? ground.toBe(LIGHT) : ground.not.toBe(LIGHT));
      }
    });
  });
}

/** The size a logo is drawn at, without the empty space that keeps its shape. */
const drawnSize = (logo: Locator) =>
  logo.evaluate((image: HTMLImageElement) => {
    const { width, height } = image.getBoundingClientRect();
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
