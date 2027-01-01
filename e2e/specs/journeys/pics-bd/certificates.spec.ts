import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { certifiedPerson } from '../../../mock-api/prior-learning';
import { LOOKS, settingsCard } from './looks';
import { takePicture } from './take-picture';

const PART = 'Learning from elsewhere';
const TITLE = 'First aid at work';
const FILE = {
  name: 'first-aid.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.7\n%%EOF\n'),
};

test.skip(noMockApi, 'signs in through the mock API');

for (const { look, theme } of LOOKS) {
  test(`pictures of a learner who adds a certificate in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('learner');
    const card = await settingsCard(page, look, PART);
    await card.getByRole('button', { name: 'Add a certificate' }).click();
    const form = page.getByRole('dialog', { name: 'Add a certificate' });
    await form.getByRole('textbox', { name: 'Certificate' }).fill(TITLE);
    await form.getByRole('textbox', { name: 'From' }).fill('Harbor Training School');
    await form.getByLabel('Date').fill('2026-03-01');
    await form.locator('input[type=file]').setInputFiles(FILE);
    await takePicture(page, `certificates-1-form-${look}`);

    await form.getByRole('button', { name: 'Save' }).click();
    await expect(form).toBeHidden();
    await expect(card.getByRole('listitem')).toContainText('Waiting for review');
    await takePicture(page, `certificates-2-waiting-${look}`, card);
  });
}

test('pictures of a reviewer who reads a certificate', async ({ page, signInAs }) => {
  await signInAs('admin');
  await page.goto(`/admin/people/${certifiedPerson()}`);
  const list = page.getByRole('list', { name: PART });
  const open = list.getByRole('button', { name: `Open ${TITLE}` });
  await expect(open).toBeVisible();
  await takePicture(page, 'certificates-3-person', open);
  await open.click();
  const dialog = page.getByRole('dialog', { name: TITLE });
  await expect(dialog.getByRole('button', { name: 'Decline' })).toBeVisible();
  await takePicture(page, 'certificates-4-review');
});
