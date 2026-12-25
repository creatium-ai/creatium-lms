import process from 'node:process';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { FRONT_PAGE_URL } from '../../../helpers/ports';

test.use({ baseURL: FRONT_PAGE_URL });
test.skip(!!process.env.E2E_BASE_URL, 'A deployed LMS has its own front page setting.');

test('a visitor searches the docs and opens a guide', async ({ page }) => {
  await page.goto('/docs');
  await page.getByRole('button', { name: 'Search the docs' }).last().click();
  await page.getByRole('searchbox', { name: 'Search the docs' }).fill('railway');
  await page.getByRole('dialog').getByRole('link').first().click();
  await expect(page).toHaveURL(/\/docs\/railway/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Railway');
});

test('a guide can be read as plain text', async ({ page }) => {
  await page.goto('/docs/railway');
  await page.getByRole('button', { name: 'More ways to use this page' }).click();
  await page.getByRole('button', { name: /View as Markdown/ }).click();
  await expect(page.locator('pre.raw')).toContainText('# Railway');
});

test('a guide fits a narrow phone and has no accessibility problems', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/docs/settings');
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
});

for (const width of [320, 360, 390]) {
  test(`the words of the docs buttons stay inside them at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    // "Open in ChatGPT" and the longer "Install with ChatGPT".
    for (const guide of ['settings', 'railway']) {
      await page.goto(`/docs/${guide}`);
      await expect(page.locator('.acts .act').first()).toBeVisible();
      const wide = await page.locator('.acts .act').evaluateAll(
        (buttons, edge) =>
          buttons
            .filter((one) => {
              const words = document.createRange();
              words.selectNodeContents(one);
              const [inner, outer] = [words.getBoundingClientRect(), one.getBoundingClientRect()];
              return inner.left < outer.left || inner.right > outer.right || outer.right > edge;
            })
            .map((one) => one.textContent),
        width,
      );
      expect(wide).toEqual([]);
    }
  });
}

test('a long name leaves the buttons of the docs on the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/docs/railway');
  await page.locator('header .brand span').evaluate((name) => {
    name.textContent = 'Acme Corporation Learning and Growth LMS';
  });
  const menu = await page.getByRole('button', { name: 'All guides' }).boundingBox();
  expect((menu?.x ?? 999) + (menu?.width ?? 0)).toBeLessThanOrEqual(390);
});

test('an unknown guide says so', async ({ request }) => {
  const answer = await request.get('/docs/nothing-here');
  expect(answer.status()).toBe(404);
  expect(await answer.text()).toContain('Go to the docs');
});
