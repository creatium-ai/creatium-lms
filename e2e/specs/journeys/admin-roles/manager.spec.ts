import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectSound } from '../../../helpers/sound';

const MANAGER = '/admin/roles?role=manager';
const AT_UNITS = `${MANAGER}#managers-over-a-unit`;
const LOADS = 10;

const main = (page: Page): Locator => page.getByRole('main');
const units = (page: Page): Locator =>
  main(page).getByRole('region', { name: 'Managers over a unit' });
const pickedCard = (page: Page): Locator =>
  main(page).getByRole('navigation', { name: 'Roles' }).locator('li:has(> [aria-current])');
const borderOf = (card: Locator): Promise<string> =>
  card.evaluate((node) => getComputedStyle(node).borderTopWidth);

test.describe('the role of a manager', () => {
  test('says who sees what before it is given, with the way to one team', async ({
    page,
    signInAs,
  }) => {
    await signInAs('it-admin');
    await page.goto(MANAGER);
    await expect(
      main(page).getByText('Sees how everyone is doing, or only their own teams.'),
    ).toBeVisible();
    await main(page).getByRole('button', { name: 'Give this role' }).click();
    await expect(main(page).getByText(/^They will see everyone’s progress\./)).toBeVisible();
    await expectSound(page);
    await main(page).getByRole('link', { name: 'Managers over a unit' }).click();
    await expect(units(page).getByRole('heading').first()).toBeInViewport();
  });

  test('a full load of the address of the units lands there, every time', async ({
    page,
    signInAs,
  }) => {
    test.slow();
    await signInAs('it-admin');
    for (let load = 0; load < LOADS; load += 1) {
      await page.goto('about:blank');
      await page.goto(AT_UNITS);
      await expect(units(page).getByRole('heading').first()).toBeInViewport({ timeout: 3000 });
    }
  });

  test('which role is picked shows with forced colors too', async ({ page, signInAs }) => {
    await signInAs('it-admin');
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto(MANAGER);
    const others = main(page)
      .getByRole('navigation', { name: 'Roles' })
      .locator('li:not(:has(> [aria-current]))');
    await expect(pickedCard(page)).toBeVisible();
    expect(await borderOf(pickedCard(page))).toBe('3px');
    expect(await borderOf(others.first())).not.toBe('3px');
  });
});
