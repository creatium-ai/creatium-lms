import { LEARNER_THEMES } from '@open-lms/contracts';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

const SETTINGS = '/admin/settings/messages';
const MESSAGES = '/learner/messages';
const BAD = 'Do your own work!';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function expectSound(page: Page): Promise<void> {
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
}

async function turnOn(page: Page): Promise<void> {
  await page.goto(SETTINGS);
  await page.getByRole('switch', { name: 'Messages between people' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByText('Nothing reported')).toBeVisible();
}

async function say(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Message' }).fill(text);
  await button(page, 'Send').click();
  await expect(page.getByRole('log')).toContainText(text);
}

/** From the course to the person who runs it, and to the first message. */
async function begin(page: Page, text: string): Promise<void> {
  await page.goto(MESSAGES);
  await page.getByRole('link', { name: 'New message' }).click();
  await page.getByRole('link', { name: 'Safety at work' }).click();
  await page.getByRole('link', { name: /Mara Voss/ }).click();
  await expect(page.getByText(/Admins can’t open your messages/)).toBeVisible();
  await expectSound(page);
  await say(page, text);
}

test('two people write, one reports a message, and only that reaches the admin', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await turnOn(page);
  await expectSound(page);

  await signInAs('learner');
  await begin(page, 'Can I swap my shift? See https://example.test/shifts');
  await expect(page.getByRole('link', { name: 'https://example.test/shifts' })).toBeVisible();

  await signInAs('author');
  await page.goto(MESSAGES);
  await page.getByRole('link', { name: /Unread/ }).click();
  await say(page, BAD);

  await signInAs('learner');
  await page.goto(MESSAGES);
  await expectSound(page);
  await page.getByRole('link', { name: /Mara Voss/ }).click();
  await button(page, 'Actions for a message from Mara Voss').click();
  await page.getByRole('menuitem', { name: 'Report' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Report' }).click();
  await expect(page.getByText('Reported. An admin will look at it.')).toBeVisible();
  await button(page, 'Block').click();
  await expect(page.getByText('You blocked this person. They can’t write to you.')).toBeVisible();
  await expectSound(page);

  await signInAs('it-admin');
  await page.goto(SETTINGS);
  await expect(page.getByText(BAD)).toBeVisible();
  await expectSound(page);
  await button(page, 'Close report').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Close report' }).click();
  await expect(page.getByText('Nothing reported')).toBeVisible();
});

for (const theme of LEARNER_THEMES) {
  test(`a conversation fits a phone in ${theme}`, async ({ page, request, signInAs }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await pickTheme(request, await signInAs('it-admin'), theme);
    await turnOn(page);
    await signInAs('learner');
    await begin(page, 'A-word-without-any-space-'.repeat(8));
    await expectSound(page);
    await page.goto(MESSAGES);
    await expectSound(page);
  });
}
