import type { Page } from '@playwright/test';
import { expect, test } from '../../fixtures/test';
import { expectNoA11yViolations } from '../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../helpers/layout';
import { noMockApi } from '../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

const PLACE = '/admin/settings/notifications';
const INBOX = '/learner/notifications';
const ADMIN = 'it-admin';
const BUTTON = 'button';
const MAIN = 'main';
const NAME = 'Notifications';
const TITLE = 'New safety course';
const MESSAGE = 'Please finish it before Friday.';

async function write(page: Page, title: string): Promise<void> {
  await page.getByRole(BUTTON, { name: 'New notification' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('textbox', { name: 'Message' }).fill(MESSAGE);
}

async function send(page: Page, word = 'Send', to = 'to'): Promise<void> {
  const action = { name: word, exact: true };
  await page.getByRole(MAIN).getByRole(BUTTON, action).click();
  const prompt = page.getByRole('alertdialog', { name: `${word} ${to} everyone?` });
  await prompt.getByRole(BUTTON, action).click();
}

/** A local time `days` from now, as the field for a date and time holds it. */
const localIn = (page: Page, days: number): Promise<string> =>
  page.evaluate((ahead) => {
    const day = new Date();
    day.setDate(day.getDate() + ahead);
    const two = (part: number) => String(part).padStart(2, '0');
    return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}T10:00`;
  }, days);

test('a message reaches a learner, who opens it, and the admin sees that', async ({
  page,
  signInAs,
}) => {
  await signInAs(ADMIN);
  await page.goto(PLACE);
  await expect(page.getByText('No notifications yet')).toBeVisible();
  await write(page, TITLE);
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await send(page);
  await expect(page.getByText('Notification sent.')).toBeVisible();
  await expect(page.getByRole(MAIN)).toContainText('0 of 4 opened');

  await signInAs('learner');
  await page.goto('/learner');
  await page.getByRole('link', { name: 'Notifications, 1 unread' }).click();
  await expect(page).toHaveURL(INBOX);
  await expect(page.getByRole('heading', { name: NAME })).toBeVisible();
  await expect(page.getByRole(MAIN)).toContainText(MESSAGE);
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await page.getByRole(BUTTON, { name: 'Mark all as read' }).click();
  await expect(page.getByRole('link', { name: NAME, exact: true })).toBeVisible();

  await signInAs(ADMIN);
  await page.goto(PLACE);
  await expect(page.getByRole(MAIN)).toContainText('1 of 4 opened');
});

test('a message for later does not reach a learner, and can be canceled', async ({
  page,
  signInAs,
}) => {
  await signInAs(ADMIN);
  await page.goto(PLACE);
  await write(page, 'See you next week');
  await page.getByRole('combobox', { name: 'When' }).click();
  await page.getByRole('option', { name: 'Schedule' }).click();
  await page.getByLabel('Date and time').fill(await localIn(page, 7));
  await send(page, 'Schedule', 'for');
  await expect(page.getByText('Notification scheduled.')).toBeVisible();

  await signInAs('learner');
  await page.goto(INBOX);
  // By its role: while the page streams in, a hidden copy of its text is there for a moment.
  await expect(page.getByRole('paragraph').filter({ hasText: 'Nothing new' })).toBeVisible();

  await signInAs(ADMIN);
  await page.goto(PLACE);
  await page.getByText('See you next week').click();
  const action = { name: 'Cancel notification', exact: true };
  await page.getByRole(BUTTON, action).click();
  const prompt = page.getByRole('alertdialog', { name: 'Cancel this notification?' });
  await prompt.getByRole(BUTTON, action).click();
  await expect(page.getByText('Notification canceled.')).toBeVisible();
  await expect(page.getByText('No notifications yet')).toBeVisible();
});
