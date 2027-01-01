import { type Locator, type Page } from '@playwright/test';
import { LEARNER_THEMES } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { openRow } from '../../../helpers/open-row';

test.skip(noMockApi, 'signs in through the mock API');

const TITLE = 'Emails and alerts';
const DUE = 'Email me about due dates';

const cardOf = (page: Page): Locator => page.getByRole('region', { name: TITLE });
const one = (page: Page, name: string): Locator => cardOf(page).getByRole('switch', { name });

test('due date emails are turned off, and the new course emails stay', async ({
  page,
  signInAs,
}) => {
  await signInAs('learner');
  await page.goto('/settings');
  await expect(one(page, DUE)).toBeChecked();
  await one(page, DUE).focus();
  await page.keyboard.press('Space');
  await expect(one(page, DUE)).not.toBeChecked();
  await expect(one(page, DUE)).toBeFocused();
  await expectNoA11yViolations(page);

  await page.reload();
  await expect(one(page, DUE)).not.toBeChecked();
  await expect(one(page, 'Email me about new courses')).toBeChecked();
  await expect(one(page, 'Alert my phone about new messages')).toBeChecked();
});

test('a choice that was not saved says so, and can be made again', async ({
  pageExpecting,
  request,
  signInAs,
}) => {
  const token = await signInAs('learner');
  const page = await pageExpecting([/status of 50\d/, /^HTTP 50\d: /]);
  await page.goto('/settings');
  await change(request, token, { action: 'fail-notices', count: 99 });
  await one(page, DUE).click();
  await expect(cardOf(page).getByRole('alert')).toHaveText('That was not saved. Try again.');
  await expect(one(page, DUE)).toBeChecked();
  await change(request, token, { action: 'fail-notices', count: 0 });
  await one(page, DUE).click();
  await expect(one(page, DUE)).not.toBeChecked();
  await expect(cardOf(page).getByRole('alert')).toHaveText('');
});

test('on a phone the title is seen once, and the card is still named', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.skip(!isMobile, 'a wide window has no row above the card');
  await pickTheme(request, await signInAs('it-admin'), 'atlas');
  await signInAs('learner');
  await page.goto('/settings');
  await openRow(page, TITLE);
  await expect(one(page, DUE)).toBeVisible();
  const title = cardOf(page).getByRole('heading', { name: TITLE });
  await expect.poll(async () => (await title.boundingBox())?.height).toBeLessThanOrEqual(1);
});

for (const look of LEARNER_THEMES) {
  test(`fits every window in ${look}`, async ({ page, request, signInAs }) => {
    test.slow();
    await pickTheme(request, await signInAs('it-admin'), look);
    await signInAs('learner');
    await page.goto('/settings');
    await atEverySize(page, async () => {
      await openRow(page, TITLE, look);
      await expect(one(page, DUE)).toBeVisible();
    });
  });
}
