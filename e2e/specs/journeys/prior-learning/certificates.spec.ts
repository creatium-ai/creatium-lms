import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { certifiedPerson } from '../../../mock-api/prior-learning';
import { LearnerPage } from '../../../pages/learner-page';

const FILE = {
  name: 'first-aid.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.7\n%%EOF\n'),
};

test('a learner adds a certificate with a file, and removes it', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('learner');
  await learner.open('/settings');
  const card = learner.main.getByRole('region', { name: 'Learning from elsewhere' });
  await card.getByRole('button', { name: 'Add a certificate' }).click();

  const form = page.getByRole('dialog', { name: 'Add a certificate' });
  await form.getByRole('textbox', { name: 'Certificate' }).fill('First aid at work');
  await form.getByRole('textbox', { name: 'From' }).fill('Harbor Training School');
  await form.getByLabel('Date').fill('2026-03-01');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByText('Add a link or a file.')).toBeVisible();
  await form.locator('input[type=file]').setInputFiles(FILE);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  await expect(card.getByRole('listitem')).toContainText('Waiting for review');
  await expectNoHorizontalOverflow(page);

  await page.reload();
  await card.getByRole('button', { name: /^Open/ }).click();
  const dialog = page.getByRole('dialog', { name: 'First aid at work' });
  await expect(dialog.getByRole('link', { name: 'Download the file (PDF)' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Remove' }).first().click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await expect(card.getByRole('listitem')).toHaveCount(0);
});

test('every word of the form reads well in Room', async ({ page, signInAs, request }) => {
  const learner = new LearnerPage(page);
  await pickTheme(request, await signInAs('it-admin'), 'studio');
  await signInAs('learner');
  await learner.open('/settings');
  await learner.main.getByRole('button', { name: 'Add a certificate' }).click();
  const form = page.getByRole('dialog', { name: 'Add a certificate' });
  await expectNoA11yViolations(page);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByText('Add a link or a file.')).toBeVisible();
  await form.locator('input[type=file]').setInputFiles(FILE);
  await expect(form.getByText(FILE.name)).toBeVisible();
  await expectNoA11yViolations(page);
});

test('a reviewer declines a certificate with a reason', async ({ page, signInAs }) => {
  await signInAs('admin');
  await page.goto(`/admin/people/${certifiedPerson()}`);
  const certificates = page.getByRole('list', { name: 'Learning from elsewhere' });
  await certificates.getByRole('button', { name: 'Open First aid at work' }).click();
  const dialog = page.getByRole('dialog', { name: 'First aid at work' });
  await dialog.getByRole('button', { name: 'Decline' }).click();
  await expect(dialog.getByText(/^Say why/)).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Reason' }).fill('The name on it is not yours');
  await dialog.getByRole('button', { name: 'Decline' }).click();
  await expect(dialog).toBeHidden();
  await expect(certificates).toContainText('Declined by Priya Nair');
  await expectNoHorizontalOverflow(page);
});
