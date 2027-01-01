import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { loseAnswers } from '../../../helpers/lose-answers';
import { controlPeople } from '../../../helpers/people-api';

const PATH = '/admin/settings/email';

/** Makes a change, and waits for the answer to it. */
const savedOn = (page: Page) => async (change: () => Promise<void>) => {
  const answer = page.waitForResponse((response) => response.request().method() === 'POST');
  await change();
  await (await answer).finished();
};

test('an admin chooses days and weekly manager emails', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('it-admin');
  await page.goto(PATH);
  const main = page.getByRole('main');
  const toggle = main.getByRole('switch', { name: 'Due date reminders' });
  const before = main.getByRole('group', { name: 'Before the due date' });
  const after = main.getByRole('group', { name: 'After the due date' });
  const saved = savedOn(page);
  const managers = main.getByRole('checkbox', { name: 'Who is late' });
  const finished = main.getByRole('checkbox', { name: 'Who finished a course' });
  await expect(toggle).not.toBeChecked();
  await expect(before).toHaveCount(0);
  await expect(managers).toHaveCount(0);
  await saved(() => toggle.click());
  await expect(managers).not.toBeChecked();
  await expect(finished).not.toBeChecked();
  await saved(() => managers.check());
  await saved(() => finished.check());
  await expect(before.getByRole('checkbox', { name: '7 days' })).toBeChecked();
  await expect(before.getByRole('checkbox', { name: '14 days' })).not.toBeChecked();
  await saved(() => after.getByRole('checkbox', { name: '14 days' }).check());
  await saved(() => before.getByRole('checkbox', { name: '1 day' }).uncheck());
  await page.reload();
  await atEverySize(page, async () => {
    await expect(toggle).toBeChecked();
    await expect(managers).toBeChecked();
    await expect(managers).toHaveAccessibleDescription(/with overdue courses/);
    await expect(finished).toBeChecked();
    await expect(finished).toHaveAccessibleDescription(/finished a course last week/);
    await expect(before.getByRole('checkbox', { name: '1 day' })).not.toBeChecked();
    await expect(after.getByRole('checkbox', { name: '14 days' })).toBeChecked();
  });
  await saved(() => toggle.click());
  await page.reload();
  await expect(toggle).not.toBeChecked();
  await expect(after).toHaveCount(0);
  await expect(managers).toHaveCount(0);
  await saved(() => toggle.click());
  await expect(managers).toBeChecked();
  await expect(finished).toBeChecked();
  await saved(() => managers.uncheck());
  await page.reload();
  await expect(managers).not.toBeChecked();
  await expect(finished).toBeChecked();
  await saved(() => finished.uncheck());
  await page.reload();
  await expect(finished).not.toBeChecked();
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

test('a day that was saved without an answer stays, and so does the one ticked after it', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto(PATH);
  const main = page.getByRole('main');
  await savedOn(page)(() => main.getByRole('switch', { name: 'Due date reminders' }).click());
  const before = main
    .getByRole('group', { name: 'Before the due date' })
    .getByRole('checkbox', { name: '14 days' });
  const after = main
    .getByRole('group', { name: 'After the due date' })
    .getByRole('checkbox', { name: '14 days' });
  // The first change is saved. The page reads how it stands, and goes on with the second.
  await loseAnswers(page, PATH, { count: 1, until: () => expect(after).toBeChecked() });
  const answer = page.waitForResponse(
    (response) => response.request().postData()?.includes('"daysAfter":[1,7,14]') ?? false,
  );
  await before.click();
  await after.click();
  await (await answer).finished();
  await expect(main.getByRole('alert')).toHaveCount(0);
  await page.reload();
  await expect(before).toBeChecked();
  await expect(after).toBeChecked();
});

test('without email the days cannot be changed, and the reminders can be turned off', async ({
  page,
  signInAs,
  request,
}) => {
  test.slow();
  const token = await signInAs('it-admin');
  await page.goto(PATH);
  const main = page.getByRole('main');
  const toggle = main.getByRole('switch', { name: 'Due date reminders' });
  const saved = savedOn(page);
  await saved(() => toggle.click());
  const managers = main.getByRole('checkbox', { name: 'Who is late' });
  await saved(() => managers.check());
  await controlPeople(request, token, { op: 'mail', mode: 'not_configured' });
  await page.reload();
  const days = main.getByRole('group', { name: /the due date/ }).getByRole('checkbox');
  await atEverySize(page, async () => {
    await expect(main.getByText('This LMS cannot send email yet.').last()).toBeVisible();
    // Four before the due date and four after it.
    await expect(days).toHaveCount(8);
    for (const day of await days.all()) {
      await expect(day).toBeDisabled();
    }
  });
  await expectNoA11yViolations(page);
  await saved(() => managers.uncheck());
  await expect(managers).toBeDisabled();
  await saved(() => toggle.click());
  await expect(days).toHaveCount(0);
  await page.reload();
  await expect(toggle).toHaveCount(0);
});

test('where companies share a mail server, each has its own switch', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('two-lms');
  await page.goto(PATH);
  const main = page.getByRole('main');
  await atEverySize(page, async () => {
    await expect(main.getByRole('switch', { name: 'Due date reminders' })).toBeVisible();
    await expect(main.getByRole('radio')).toHaveCount(0);
  });
});
