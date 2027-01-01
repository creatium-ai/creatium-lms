import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectSaved } from '../../../helpers/brand';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { LOOKS } from './looks';
import { takePicture } from './take-picture';

const CHANGES = [
  ['Behind the pages', 'Plain color', '2-plain-color'],
  ['Text in lessons', 'Large', '3-large-text'],
  ['Line spacing in lessons', 'Roomy', '4-roomy-lines'],
] as const;

test.skip(noMockApi, 'signs in through the mock API');

async function change(card: Locator, group: string, name: string): Promise<void> {
  const option = card.getByRole('group', { name: group }).getByRole('button', { name });
  await option.click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByRole('status')).toHaveText('Saved');
}

async function openBrand(page: Page): Promise<Locator> {
  await page.goto('/admin/brand');
  const card = page.getByRole('region', { name: 'Learner pages' });
  await expect(card).toBeVisible();
  return card;
}

for (const { look, theme } of LOOKS) {
  test(`pictures of Brand > Learner pages in ${look}`, async ({ page, request, signInAs }) => {
    test.slow();
    await pickTheme(request, await signInAs('it-admin'), theme);
    const card = await openBrand(page);
    await takePicture(page, `look-admin-1-opens-${look}`, card);
    for (const [group, name, file] of CHANGES) {
      await change(card, group, name);
      await takePicture(page, `look-admin-${file}-${look}`, card);
    }
  });

  test(`pictures of the sample in other colors in ${look}`, async ({ page, request, signInAs }) => {
    test.slow();
    await pickTheme(request, await signInAs('it-admin'), theme);
    const card = await openBrand(page);
    // The color lies over its own radio button, so this is done with the keyboard.
    await page.getByRole('radio', { name: 'Plum and coral' }).press('Space');
    await expectSaved(page, 'colors');
    await takePicture(page, `look-admin-5-other-colors-${look}`, card);
    await change(card, 'Behind the pages', 'Plain color');
    await takePicture(page, `look-admin-6-other-colors-plain-${look}`, card);
  });
}
