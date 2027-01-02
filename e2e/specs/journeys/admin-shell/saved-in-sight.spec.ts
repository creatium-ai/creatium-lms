import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { expectInSight } from '../../../helpers/in-sight';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

const PHONE = { width: 360, height: 800 };
const main = (page: Page): Locator => page.getByRole('main');
const save = (page: Page): Locator => main(page).getByRole('button', { name: 'Save', exact: true });

test('what came of saving the AI coach is seen from the foot of its page', async ({
  page,
  signInAs,
}) => {
  test.slow();
  await page.setViewportSize(PHONE);
  await signInAs('it-admin');
  await page.goto('/admin/settings/ai-coach');
  let count = 0;
  const saveAnother = async () => {
    count += 1;
    await main(page).getByLabel('Name', { exact: true }).fill(`Practice coach ${count}`);
    await save(page).click();
    const said = main(page).getByRole('status').filter({ hasText: 'Saved. Learners see it' });
    await expectInSight(page, said);
  };
  await test.step('on a small phone', saveAnother);
  await atEverySize(page, saveAnother);
});

test('a file that cannot be used for the coach is said in sight', async ({ page, signInAs }) => {
  await page.setViewportSize(PHONE);
  await signInAs('it-admin');
  await page.goto('/admin/settings/ai-coach');
  await expect(save(page)).toBeVisible();
  await save(page).scrollIntoViewIfNeeded();
  const file = { name: 'coach.png', mimeType: 'image/png', buffer: Buffer.from('no picture') };
  const said = main(page).getByRole('alert').filter({ hasText: /\S/ });
  await expect(async () => {
    await main(page).locator('input[type=file]').setInputFiles(file);
    await expect(said).toHaveCount(1, { timeout: 2000 });
  }).toPass();
  await expectInSight(page, said);
});

test('a message that is in sight already moves neither the page nor the focus', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto('/admin/settings/general');
  const said = main(page).getByRole('status').filter({ hasText: 'Saved.' });
  // The first is too short for the whole page, so it can be scrolled. Only a little: the message
  // stands above the name, and the page has other cards below it.
  for (const height of [480, PHONE.height, 1200]) {
    await test.step(`${PHONE.width} x ${height}`, async () => {
      await page.setViewportSize({ width: PHONE.width, height });
      await main(page).getByLabel('Company name').fill(`North School ${height}`);
      await page.evaluate(() => window.scrollTo(0, 24));
      const stood = await page.evaluate(() => window.scrollY);
      if (height === 480) {
        expect(stood).toBeGreaterThan(0);
      }
      await page.keyboard.press('Enter');
      await expectInSight(page, said);
      expect(await page.evaluate(() => window.scrollY)).toBe(stood);
      await expect(main(page).getByLabel('Company name')).toBeFocused();
    });
  }
});
