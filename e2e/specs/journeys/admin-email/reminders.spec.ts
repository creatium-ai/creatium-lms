import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';

const PATH = '/admin/settings/email';

test('an admin turns on due date reminders, picks the days, and turns them off', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto(PATH);
  const main = page.getByRole('main');
  const toggle = main.getByRole('switch', { name: 'Due date reminders' });
  const before = main.getByRole('group', { name: 'Before the due date' });
  const after = main.getByRole('group', { name: 'After the due date' });
  const saved = async (change: () => Promise<void>) => {
    const answer = page.waitForResponse((response) => response.request().method() === 'POST');
    await change();
    await (await answer).finished();
  };
  await expect(toggle).not.toBeChecked();
  await expect(before).toHaveCount(0);
  await saved(() => toggle.click());
  await expect(before.getByRole('checkbox', { name: '7 days' })).toBeChecked();
  await expect(before.getByRole('checkbox', { name: '14 days' })).not.toBeChecked();
  await saved(() => after.getByRole('checkbox', { name: '14 days' }).check());
  await saved(() => before.getByRole('checkbox', { name: '1 day' }).uncheck());
  await page.reload();
  await atEverySize(page, async () => {
    await expect(toggle).toBeChecked();
    await expect(before.getByRole('checkbox', { name: '1 day' })).not.toBeChecked();
    await expect(after.getByRole('checkbox', { name: '14 days' })).toBeChecked();
  });
  await saved(() => toggle.click());
  await page.reload();
  await expect(toggle).not.toBeChecked();
  await expect(after).toHaveCount(0);
});

test('where companies share a mail server, each has its own switch', async ({ page, signInAs }) => {
  await signInAs('two-lms');
  await page.goto(PATH);
  const main = page.getByRole('main');
  await atEverySize(page, async () => {
    await expect(main.getByRole('switch', { name: 'Due date reminders' })).toBeVisible();
    await expect(main.getByRole('radio')).toHaveCount(0);
  });
});
