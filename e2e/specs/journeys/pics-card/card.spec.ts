import { expect, test } from '../../../fixtures/test';
import { GOOGLE_URL } from '../../../helpers/ports';

test.use({ baseURL: GOOGLE_URL });

test('the sign-in card, before and after', async ({ page }, info) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await page.waitForTimeout(1500);
  const name = info.project.name;
  await page.screenshot({ path: `pics/card-after-${name}.png` });
  const found = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('section')].filter((one) =>
      getComputedStyle(one).backgroundImage.includes('145deg'),
    );
    for (const one of cards) {
      one.style.background =
        'linear-gradient(145deg, rgb(255 255 255 / 86%), rgb(255 255 255 / 61%))';
    }
    return cards.length;
  });
  expect(found).toBeGreaterThan(0);
  await page.screenshot({ path: `pics/card-before-${name}.png` });
});
