import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

/** Fills what the browser lets this tab keep, up to the last few characters. */
const fillTab = (page: Page): Promise<void> =>
  page.evaluate(() => {
    let filler = '';
    for (let size = 4_194_304; size >= 16; size = Math.floor(size / 2)) {
      try {
        const more = filler + 'x'.repeat(size);
        window.sessionStorage.setItem('filler', more);
        filler = more;
      } catch {
        // Half as much may still fit.
      }
    }
  });

test('changes that are too large to keep do not cost another course its changes', async ({
  page,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  await signInAs('author');
  page.on('dialog', (dialog) => void dialog.accept());
  await modules.open(COURSES.draft);
  await modules.name(1).fill('Read this first');
  await fillTab(page);

  await test.step('the larger course finds no room for its own', async () => {
    await modules.open(COURSES.divided);
    await modules.name(1).fill('Before you start');
    await modules.open(COURSES.divided);
    await expect(modules.name(1)).not.toHaveValue('Before you start');
  });

  await modules.open(COURSES.draft);
  await expect(modules.name(1)).toHaveValue('Read this first');
});
