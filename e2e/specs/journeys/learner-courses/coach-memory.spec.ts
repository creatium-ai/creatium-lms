import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';

test('a learner turns off what coaches remember, and it stays off', async ({ page, signInAs }) => {
  await signInAs('learner');
  await page.goto('/settings');
  const memory = page.getByRole('region', { name: 'What your coaches remember' });
  await expectNoHorizontalOverflow(page);

  await memory.getByRole('button', { name: 'Delete it' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete it' }).click();
  await expect(memory.getByRole('status')).toContainText('Deleted');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  await memory.getByRole('button', { name: 'Turn off' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Turn off' }).click();
  await expect(memory.getByRole('status')).toContainText('Turned off');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expectNoA11yViolations(page);

  await page.reload();
  await expect(memory.getByRole('button', { name: 'Turn on' })).toBeVisible();
  await expect(memory.getByRole('button', { name: 'Delete it' })).toHaveCount(0);
});
