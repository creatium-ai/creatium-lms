import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { openRow } from '../../../helpers/open-row';
import { expectTouchTarget } from '../../../helpers/targets';
import { PERSON_DATA_FILES } from '../../../helpers/zip-files';
import { FIXTURES } from '../../../mock-api/people-data';
import { PeoplePage } from '../../../pages/people-page';

test.skip(noMockApi, 'signs in through the mock API');

async function saves(page: Page, button: string): Promise<void> {
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: button }).click();
  const file = await saved;
  // The name stays in lists of downloads, so it says nobody's name.
  expect(file.suggestedFilename()).toMatch(/^personal-data-\d{4}-\d{2}-\d{2}\.zip$/);
  const bytes = await readFile(await file.path());
  expect(bytes.subarray(0, 2).toString()).toBe('PK');
  expect(PERSON_DATA_FILES.filter((name) => !bytes.includes(name))).toEqual([]);
}

test('an admin downloads the data of a person', async ({ page, signInAs, isMobile }) => {
  const people = new PeoplePage(page);
  await signInAs('it-admin');
  await people.openPerson(FIXTURES.plain);
  const button = people.section('Status').getByRole('button', { name: 'Download their data' });
  if (isMobile) {
    await expectTouchTarget(button, 'download');
  }
  await saves(page, 'Download their data');
  await expect(button).toBeVisible();
  await atEverySize(page, async () => expect(button).toBeVisible());
});

test('a manager is not offered it', async ({ page, signInAs }) => {
  const people = new PeoplePage(page);
  await signInAs('manager');
  await people.openPerson(FIXTURES.plain);
  await expect(people.section('Status')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download their data' })).toHaveCount(0);
});

for (const look of ['paper', 'studio', 'atlas'] as const) {
  test(`a learner downloads their own data in ${look}`, async ({
    page,
    request,
    signInAs,
    isMobile,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), look);
    await signInAs('learner');
    await page.goto('/settings');
    const button = page.getByRole('button', { name: 'Download my data' });
    await openRow(page, 'Your data', look);
    if (isMobile) {
      await expectTouchTarget(button, 'download');
    }
    await saves(page, 'Download my data');
    await atEverySize(page, async () => {
      await openRow(page, 'Your data', look);
      await expect(button).toBeVisible();
    });
  });
}
