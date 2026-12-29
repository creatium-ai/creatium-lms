import { expect, test } from '../../../fixtures/test';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { ADMIN_SIGN_IN, AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'checks the standard look in the mock LMS');

const PAPER = 'rgb(254, 251, 246)';
const WHITE = 'rgb(255, 255, 255)';

test('sign-in and the admin home share the light paper', async ({ page, signInAs, isMobile }) => {
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: ADMIN_SIGN_IN })).toBeVisible();
  await expect(page.getByRole('main')).toHaveCSS('background-color', PAPER);
  await expectNoHorizontalOverflow(page);
  const signIn = await page
    .getByRole('main')
    .evaluate((main) => main.style.getPropertyValue('--entry-photo'));

  await signInAs('it-admin');
  await new AdminShellPage(page).openShell();
  await expect(page.locator('[data-ground="pattern"]')).toHaveCSS('background-color', PAPER);
  // Desktop cards become unfilled rows in the phone layout.
  const card = page.locator('main .MuiCard-root').first();
  await expect(card).toHaveCSS('background-color', isMobile ? 'rgba(0, 0, 0, 0)' : WHITE);
  await expectNoHorizontalOverflow(page);
  const home = await page
    .locator('[data-home-banner]')
    .evaluate((banner) => banner.style.getPropertyValue('--home-photo'));

  await page.goto('/admin/brand');
  for (const [kind, photo] of [
    ['signIn', signIn],
    ['adminHome', home],
  ] as const) {
    const src = await page.locator('img[data-kind="' + kind + '"]').getAttribute('src');
    expect(photo).toBe('url("' + src + '")');
  }
});

for (const theme of ['atlas', 'paper'] as const) {
  test(`${theme} keeps skills on white cards`, async ({ page, request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('learner');
    await page.goto('/learner');
    const skill = page
      .getByRole('listitem')
      .filter({
        has: page.getByRole('link', { name: /^Analytics for / }),
      })
      .first();
    await expect(skill).toHaveCSS('background-color', WHITE);
    await expect(skill).toHaveCSS('background-image', 'none');
    await expect(page.locator('[data-menu]').first()).toHaveCSS('background-color', PAPER);
    await expectNoHorizontalOverflow(page);
  });
}
