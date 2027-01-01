import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { openRow } from '../../../helpers/open-row';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

const PLACE = '/admin/settings/policies';
const POLICY = 'Code of conduct';
const WANTED = '/courses';
/** The web app believes for a minute that a person has nothing to accept. */
const A_MINUTE = 75_000;

const gate = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Please read and accept' });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

/** Where it is another day than in UTC at this moment. */
const timezoneId = new Date().getUTCHours() < 10 ? 'Pacific/Pago_Pago' : 'Pacific/Kiritimati';
test.use({ timezoneId });
/** The same words as on the screen, such as "Jan 2, 2027". The test can run over midnight. */
const days = (): RegExp => {
  const day = { day: 'numeric', month: 'short', year: 'numeric', timeZone: timezoneId } as const;
  const format = new Intl.DateTimeFormat('en-US', day);
  return new RegExp(
    [Date.now() - 10 * 60_000, Date.now()].map((at) => format.format(at)).join('|'),
  );
};

const SOURCE = '<h2 onclick="alert(1)">Rules</h2><p>Be kind.</p><script>alert(1)</script>';

/** Plain text on the clipboard, without asking the browser for its own. */
const paste = (page: Page, text: string) =>
  page.getByRole('textbox', { name: 'Text' }).evaluate((box, words) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', words);
    box.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  }, text);

/** Pastes the source of a page, and makes its last word bold. */
async function writePolicy(page: Page): Promise<void> {
  const text = page.getByRole('textbox', { name: 'Text' });
  await text.click();
  await paste(page, SOURCE);
  await expect(text.getByRole('heading', { name: 'Rules' })).toBeVisible();
  await expect(page.getByText('Pasted as HTML.')).toBeVisible();
  await page.keyboard.type(' Always');
  for (const _letter of 'Always') {
    await page.keyboard.press('Shift+ArrowLeft');
  }
  await press(page, 'Bold');
  await expect(text.locator('strong')).toHaveText('Always');
}

async function openUntilAsked(page: Page, path: string): Promise<void> {
  await expect(async () => {
    await page.goto(path);
    await expect(gate(page)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: A_MINUTE });
}

test('a policy is published, accepted once and read again later', async ({
  page,
  request,
  signInAs,
}) => {
  test.setTimeout(4 * A_MINUTE);
  await pickTheme(request, await signInAs('it-admin'), 'atlas');

  await test.step('an admin writes and publishes it', async () => {
    await page.goto(PLACE);
    await expect(page.getByText('No policies yet')).toBeVisible();
    await expectSound(page);
    await press(page, 'Add a policy');
    await page.getByRole('textbox', { name: 'Title' }).fill(POLICY);
    await writePolicy(page);
    await expectSound(page);
    await press(page, 'Publish');
    await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
    await expect(page).toHaveURL(/\/admin\/settings\/policies\/[0-9a-f-]{36}$/);
  });

  await test.step('the admin has to accept it too, and can', async () => {
    await openUntilAsked(page, PLACE);
    await press(page, 'Accept');
    await expect(page.getByText('1 of 4 accepted')).toBeVisible();
    await expect(page.getByText(/^Version 1, published /)).toHaveText(days());
    await expect(page).toHaveURL(PLACE);
  });

  await test.step('a learner reads it first, with no menu, then has the page they asked for', async () => {
    await signInAs('learner');
    await openUntilAsked(page, WANTED);
    await expect(page.getByRole('heading', { name: 'Rules' })).toBeVisible();
    await expect(page.locator('strong', { hasText: 'Always' })).toBeVisible();
    await expect(page.getByText('alert(1)')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Courses' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expectSound(page);
    await press(page, 'Accept');
    await expect(gate(page)).toHaveCount(0);
    await expect(page).toHaveURL(WANTED);
    await page.goto(WANTED);
    await expect(gate(page)).toHaveCount(0);
  });

  await test.step('it is in their settings', async () => {
    await page.goto('/settings');
    const mine = page.getByRole('region', { name: 'Policies' });
    await atEverySize(page, async () => {
      await openRow(page, 'Policies');
      await expect(mine).toBeVisible();
      // On a phone the row says it already.
      const isPhone = (page.viewportSize()?.width ?? 0) < 700;
      await expect(mine.getByRole('heading', { name: 'Policies' })).toHaveCount(isPhone ? 0 : 1);
    });
    await openRow(page, 'Policies');
    await expect(mine.getByText(/^Accepted /)).toHaveText(days());
    await mine.getByRole('button', { name: /^Read/ }).click();
    await expect(page.getByRole('dialog', { name: POLICY })).toContainText('Be kind.');
  });

  await test.step('an admin stops using it, and who accepted it is kept', async () => {
    await signInAs('it-admin');
    await page.goto(PLACE);
    await page.getByRole('link', { name: POLICY }).click();
    await press(page, 'Stop using');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Stop using' }).click();
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
    await expect(page.getByText('2 people accepted it. Nobody is asked now.')).toBeVisible();
    await expectSound(page);
    await page.goto(PLACE);
    await expect(page.getByText('No longer used')).toBeVisible();
    await signInAs('learner');
    await page.goto('/settings');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Policies' })).toHaveCount(0);
  });
});

test('whoever does not manage the company has no way to its policies', async ({
  page,
  signInAs,
}) => {
  await signInAs('manager');
  await page.goto(PLACE);
  await expect(page.getByText('You do not have access to this page')).toBeVisible();
});
