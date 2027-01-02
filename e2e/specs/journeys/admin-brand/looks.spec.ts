import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectSaved, setColor } from '../../../helpers/brand';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { colorAt, distance, fillOf } from '../../../helpers/pixels';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'signs in through the mock API');

const LINES = {
  Paper: 'Light and calm. The course comes first.',
  Room: 'Dark, like a room. The coach comes first.',
  Atlas: 'Light, like a board. The overview comes first.',
};
/** What a small picture of a page may be off from the page. */
const NEAR = 12;

const outlineOf = (brand: BrandPage, name: string) =>
  brand
    .tile(name)
    .locator('> svg')
    .evaluate((picture) => getComputedStyle(picture).outlineStyle);

test('each look has just a visible name and an accessible description', async ({
  page,
  signInAs,
}) => {
  test.slow();
  const brand = new BrandPage(page);
  await signInAs('it-admin');
  await brand.open();
  await brand.look('Room').check({ force: true });
  await atEverySize(page, async () => {
    for (const [name, line] of Object.entries(LINES)) {
      await expect(brand.look(name)).toHaveAccessibleDescription(line);
      await expect(brand.tile(name).getByText(name, { exact: true })).toBeVisible();
      await expect(brand.tile(name).getByText(line)).toHaveCSS('position', 'absolute');
    }
    expect(await outlineOf(brand, 'Room')).toBe('solid');
    expect(await outlineOf(brand, 'Paper')).toBe('none');
  });
  await test.step('also with forced colors', async () => {
    await page.emulateMedia({ forcedColors: 'active' });
    expect(await outlineOf(brand, 'Room')).toBe('solid');
    await expect(brand.tile('Paper').locator('> svg')).toBeVisible();
  });
});

/** The button that goes on with a course, on the learner's Home. */
const continueOn = (page: Page) =>
  page.getByRole('main').getByRole('link', { name: 'Continue' }).first();

/** A point on that button in each sample picture, beside its words. */
const BUTTONS = [
  { name: 'Paper', across: 0.165, down: 0.777 },
  { name: 'Atlas', across: 0.116, down: 0.38 },
];

for (const { name, across, down } of BUTTONS) {
  test(`the picture of ${name} has the color learners get`, async ({ page, signInAs }) => {
    const brand = new BrandPage(page);
    await signInAs('it-admin');
    await brand.open();
    const picture = brand.tile(name).locator('> svg');
    // On phones the fixed navigation can cover an otherwise visible preview.
    const sample = async () => {
      await picture.evaluate((svg) => svg.scrollIntoView({ block: 'center', behavior: 'instant' }));
      return colorAt(picture, across, down);
    };
    const before = await sample();
    await setColor(page, '#7A1F2B');
    await brand.look(name).check({ force: true });
    const drawn = await sample();
    expect(distance(drawn, before), 'it follows the chosen color at once').toBeGreaterThan(NEAR);
    // Paper is what they have already.
    await expectSaved(page, name === 'Paper' ? 'colors' : 'theme');

    await signInAs('modules-learner');
    await page.goto('/learner');
    expect(distance(drawn, await fillOf(continueOn(page)))).toBeLessThanOrEqual(NEAR);
  });
}
