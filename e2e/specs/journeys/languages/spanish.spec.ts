import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { openRow } from '../../../helpers/open-row';
import { GOOGLE_URL } from '../../../helpers/ports';

test.skip(noMockApi, 'signs in through the mock API');
test.use({ baseURL: GOOGLE_URL });

for (const look of ['paper', 'atlas', 'studio'] as const) {
  test(`a learner chooses Spanish, and the sign-in page is in it too, in ${look}`, async ({
    page,
    context,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), look);
    await signInAs('learner');
    await page.goto('/settings');
    await openRow(page, 'Language', look);
    await page.getByRole('radio', { name: 'Español' }).click();
    await expect(page.getByText('Guardado.')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await page.reload();
    await openRow(page, 'Idioma', look);
    await expect(page.getByRole('radio', { name: 'Español' })).toBeChecked();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
    await context.clearCookies({ name: 'lms_access_token' });
    await page.goto('/sign-in');
    await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
  });
}

test('an admin chooses the language of the company', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto('/admin/settings/general');
  await page.getByRole('combobox', { name: 'Language' }).click();
  await page.getByRole('option', { name: 'Español' }).click();
  await expect(page.getByText('Guardado.')).toBeVisible();
  await page.goto('/admin/nothing-here');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Esta página no existe' }),
  ).toBeVisible();
});
