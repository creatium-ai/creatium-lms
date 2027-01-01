import { LEARNER_THEMES } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { openRow } from '../../../helpers/open-row';

test.skip(noMockApi, 'signs in through the mock API');

const TITLE = 'What coaches and roleplays remember';

for (const look of LEARNER_THEMES) {
  test(`a learner turns off what coaches remember, and it stays off, in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), look);
    await signInAs('learner');
    await page.goto('/settings');
    await openRow(page, TITLE, look);
    const memory = page.getByRole('region', { name: TITLE });
    const question = page.getByRole('alertdialog');
    await expectNoHorizontalOverflow(page);

    await memory.getByRole('button', { name: 'Delete notes' }).click();
    await question.getByRole('button', { name: 'Delete notes' }).click();
    await expect(memory.getByRole('status')).toContainText('Deleted');
    await expect(question).toHaveCount(0);

    await memory.getByRole('button', { name: 'Turn off' }).click();
    await question.getByRole('button', { name: 'Turn off' }).click();
    await expect(memory.getByRole('status')).toContainText('Turned off');
    await expect(question).toHaveCount(0);
    await expectNoA11yViolations(page);

    await page.reload();
    await openRow(page, TITLE, look);
    await expect(memory.getByRole('button', { name: 'Turn on' })).toBeVisible();
    await expect(memory.getByRole('button', { name: 'Delete notes' })).toHaveCount(0);
  });

  test(`what coaches remember fits every window in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    test.slow();
    await pickTheme(request, await signInAs('it-admin'), look);
    await signInAs('learner');
    await page.goto('/settings');
    const memory = page.getByRole('region', { name: TITLE });
    await atEverySize(page, async () => {
      await openRow(page, TITLE, look);
      await expect(memory.getByRole('button', { name: 'Delete notes' })).toBeVisible();
    });
  });
}
