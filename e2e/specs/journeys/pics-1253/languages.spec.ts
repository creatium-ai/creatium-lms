import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { openRow } from '../../../helpers/open-row';
import { GOOGLE_URL } from '../../../helpers/ports';
import { takePicture } from './take-picture';

// The mock API's made-up company.
const COMPANY = '/north-school';
const PAGES = [
  {
    code: 'en',
    name: 'English',
    welcome: 'Welcome back',
    missing: 'This page does not exist',
    title: 'Language',
    saved: 'Saved.',
  },
  {
    code: 'es',
    name: 'Español',
    welcome: 'Te damos la bienvenida',
    missing: 'Esta página no existe',
    title: 'Idioma',
    saved: 'Guardado.',
  },
] as const;

test.skip(noMockApi, 'signs in through the mock API');

/** What this browser keeps of the last visit, as a signed-out page reads it. */
const remember = (page: Page, code: string) =>
  page.context().addCookies([{ name: 'lms_language', value: code, url: GOOGLE_URL }]);

test('a picture of the sign-in page with the switch off', async ({ page }) => {
  await page.goto(COMPANY);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await takePicture(page, 'sign-in-0-switch-off');
});

test.describe('with two languages', () => {
  test.use({ baseURL: GOOGLE_URL });

  for (const { code, name, welcome, missing, title, saved } of PAGES) {
    test(`a picture of the sign-in page in ${name}`, async ({ page }) => {
      await remember(page, code);
      await page.goto(COMPANY);
      await expect(page.getByRole('heading', { name: welcome })).toBeVisible();
      await takePicture(page, `sign-in-${code}`);
    });

    test(`pictures of a person's language and a missing page in ${name}`, async ({
      page,
      request,
      signInAs,
    }) => {
      await pickTheme(request, await signInAs('it-admin'), 'atlas');
      await signInAs('learner');
      await page.goto('/settings');
      await openRow(page, 'Language');
      await page.getByRole('radio', { name, exact: true }).click();
      await expect(page.getByText(saved, { exact: true })).toBeVisible();
      const card = page.getByRole('region', { name: title, exact: true });
      await expect(card.getByRole('radio', { name, exact: true })).toBeChecked();
      await takePicture(page, `person-${code}`, card);
      await page.goto('/no-such-page');
      await expect(page.getByRole('heading', { name: missing })).toBeVisible();
      await takePicture(page, `missing-page-${code}`);
    });

    test(`pictures of the company's language and a missing admin page in ${name}`, async ({
      page,
      signInAs,
    }) => {
      await signInAs('it-admin');
      await page.goto('/admin/settings/general');
      const choice = page.getByRole('combobox', { name: title, exact: true });
      // It starts in English, so only another language is a change to save.
      if (code !== 'en') {
        await page.getByRole('combobox', { name: 'Language', exact: true }).click();
        await page.getByRole('option', { name, exact: true }).click();
        await expect(page.getByText(saved, { exact: true })).toBeVisible();
      }
      await expect(choice).toContainText(name);
      await takePicture(page, `company-${code}`, choice);
      await page.goto('/admin/nothing-here');
      await expect(page.getByRole('heading', { level: 1, name: missing })).toBeVisible();
      await takePicture(page, `missing-admin-page-${code}`);
    });
  }
});
