import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { loseAnswers } from '../../../helpers/lose-answers';

const PATH = '/admin/settings/email';

const saved = async (page: Page, change: () => Promise<void>) => {
  const answer = page.waitForResponse((response) => response.request().method() === 'POST');
  await change();
  await (await answer).finished();
};

test('an admin chooses days and weekly manager emails', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto(PATH);
  const main = page.getByRole('main');
  const toggle = main.getByRole('switch', { name: 'Due date reminders' });
  const before = main.getByRole('group', { name: 'Before the due date' });
  const after = main.getByRole('group', { name: 'After the due date' });
  const managers = main.getByRole('checkbox', { name: 'Also email team managers once a week' });
  await expect(toggle).not.toBeChecked();
  await expect(before).toHaveCount(0);
  await expect(managers).toHaveCount(0);
  await saved(page, () => toggle.click());
  await expect(managers).not.toBeChecked();
  await saved(page, () => managers.check());
  await expect(before.getByRole('checkbox', { name: '7 days' })).toBeChecked();
  await expect(before.getByRole('checkbox', { name: '14 days' })).not.toBeChecked();
  await saved(page, () => after.getByRole('checkbox', { name: '14 days' }).check());
  await saved(page, () => before.getByRole('checkbox', { name: '1 day' }).uncheck());
  await page.reload();
  await atEverySize(page, async () => {
    await expect(toggle).toBeChecked();
    await expect(managers).toBeChecked();
    await expect(managers).toHaveAccessibleDescription('They see who on their teams is late.');
    await expect(before.getByRole('checkbox', { name: '1 day' })).not.toBeChecked();
    await expect(after.getByRole('checkbox', { name: '14 days' })).toBeChecked();
  });
  await saved(page, () => toggle.click());
  await page.reload();
  await expect(toggle).not.toBeChecked();
  await expect(after).toHaveCount(0);
  await expect(managers).toHaveCount(0);
  await saved(page, () => toggle.click());
  await expect(managers).toBeChecked();
  await saved(page, () => managers.uncheck());
  await page.reload();
  await expect(managers).not.toBeChecked();
});

test('a page opened earlier does not turn them on again', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  const early = await page.context().newPage();
  const toggleOn = (one: typeof page) => one.getByRole('switch', { name: 'Due date reminders' });
  await page.goto(PATH);
  await toggleOn(page).click();
  await expect(page.getByRole('checkbox', { name: '14 days' })).toHaveCount(2);
  await early.goto(PATH);
  await expect(toggleOn(early)).toBeChecked();
  const answer = page.waitForResponse((response) => response.request().method() === 'POST');
  await toggleOn(page).click();
  await (await answer).finished();
  await early.getByRole('checkbox', { name: '14 days' }).first().click();
  await expect(
    early.getByText('The reminders were changed since you opened this page'),
  ).toBeVisible();
  await expect(toggleOn(early)).not.toBeChecked();
  await expectNoA11yViolations(early);
  await page.reload();
  await expect(toggleOn(page)).not.toBeChecked();
});

test('Back and Forward show what is saved, also when nothing at all was answered', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto('/admin/settings');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Email' }).click();
  const toggle = main.getByRole('switch', { name: 'Due date reminders' });
  await expect(toggle).not.toBeChecked();
  // The change arrives and is saved. Neither it nor the reading after it is answered.
  const answerAgain = await loseAnswers(page, PATH);
  await toggle.click();
  await expect(main.getByRole('alert')).toContainText('is not known');
  await answerAgain();

  await page.goBack();
  await expect(main.getByRole('link', { name: 'Email' })).toBeVisible();
  await page.goForward();
  await expect(toggle).toBeChecked();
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
