import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { pickFile } from '../../../helpers/files';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

// The page ignores a second press within 0.4 seconds, as a double tap.
const READ_MS = 500;
const PHOTO = new URL(
  '../../../../apps/web/app/admin/(shell)/courses/_cover/photos/desk-sunset.webp',
  import.meta.url,
);
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">' +
  '<circle cx="100" cy="100" r="90" fill="#1447C8"/></svg>';

const SKIP_KEEPS = 'If you skip, your logo and color stay in this tab';
const NO_ANSWER = [/ERR_INTERNET_DISCONNECTED/, /request failed: /];

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const black = (page: Page) => page.getByRole('radio', { name: 'Black' });
const changeLogo = (page: Page) => page.getByRole('button', { name: 'Change logo' });

async function press(page: Page, name: string, next: string): Promise<void> {
  await page.waitForTimeout(READ_MS);
  await page.getByRole('button', { name, exact: true }).click();
  await expect(heading(page)).toHaveText(next);
}

const pickLogo = (page: Page) =>
  pickFile(
    page.locator('input[type=file][aria-label="Upload a logo"]'),
    { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(LOGO) },
    changeLogo(page),
  );

/** Leaves the tab room for a color, and for no picture. */
const fillTab = (page: Page) =>
  page.evaluate(() => {
    let size = 4_000_000;
    for (let at = 0; size > 100; at += 1) {
      try {
        sessionStorage.setItem(`full-${at}`, 'x'.repeat(size));
      } catch {
        size = Math.floor(size / 2);
      }
    }
    sessionStorage.setItem('full-0', sessionStorage.getItem('full-0')?.slice(1500) ?? '');
  });

test('the emails to invite stay through Back and a reload, until they are sent', async ({
  page,
  signInAs,
}) => {
  // The mock lets only an admin among its listed people invite.
  await signInAs('it-admin');
  await page.goto('/admin/setup?step=content');
  await press(page, 'Skip', 'Invite your team');
  const emails = page.getByRole('list', { name: 'Emails' }).getByRole('listitem');
  await page.getByRole('textbox', { name: 'Emails' }).pressSequentially('jo@example.org, ');
  await press(page, 'Back', 'Start with a course');
  await press(page, 'Skip', 'Invite your team');
  await expect(emails).toHaveText(['jo@example.org']);
  await page.reload();
  await expect(emails).toHaveText(['jo@example.org']);
  await expectSound(page);

  await page.waitForTimeout(READ_MS);
  await page.getByRole('button', { name: 'Send invites' }).click();
  await expect(emails).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('jo@example.org');
});

test('an unsaved color and logo stay through a reload, and Skip forgets them', async ({
  page,
  signInAs,
}) => {
  await signInAs('new-admin');
  await page.goto('/admin/setup');
  await black(page).check();
  await pickLogo(page);
  await page.reload();
  await expect(black(page)).toBeChecked();
  await expect(changeLogo(page)).toBeVisible();
  await press(page, 'Skip', 'Start with a course');
  await page.reload();
  await press(page, 'Back', 'Make it yours');
  await expect(black(page)).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Upload a logo' })).toBeVisible();
});

test('a picture the tab has no room for is named after the reload', async ({ page, signInAs }) => {
  await signInAs('new-admin');
  await page.goto('/admin/setup');
  await fillTab(page);
  await black(page).check();
  await pickFile(
    page.locator('input[type=file][aria-label^="Change"]'),
    { name: 'photo.webp', mimeType: 'image/webp', buffer: await readFile(PHOTO) },
    page.locator('[style*="data:image/"]'),
  );
  await page.reload();
  await expect(black(page)).toBeChecked();
  const lost = page.getByText('Your picture was too large to keep in this tab. Choose it again.');
  await expect(lost).toBeVisible();
  await atEverySize(page, () => expect(lost).toBeVisible());
});

/** Picks a color and a logo, and presses Continue while no answer can come. */
async function failToSave(page: Page): Promise<void> {
  await page.goto('/admin/setup');
  await page.getByLabel('Company name').fill('North School');
  await press(page, 'Continue', 'Start with a course');
  await press(page, 'Back', 'Make it yours');
  await black(page).check();
  await pickLogo(page);
  await page.context().setOffline(true);
  await page.waitForTimeout(READ_MS);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(SKIP_KEEPS)).toBeVisible();
  await page.context().setOffline(false);
}

test('says that Skip loses nothing when the brand could not be saved', async ({
  pageExpecting,
  signInAs,
}) => {
  test.slow();
  const page = await pageExpecting(NO_ANSWER);
  await signInAs('new-admin');
  await failToSave(page);
  await atEverySize(page, () => expect(page.getByText(SKIP_KEEPS)).toBeVisible());
});

test('what could not be saved is kept after Skip, and saved on the last page', async ({
  pageExpecting,
  signInAs,
}) => {
  test.slow();
  const page = await pageExpecting(NO_ANSWER);
  await signInAs('new-admin');
  await failToSave(page);
  await press(page, 'Skip', 'Start with a course');
  await press(page, 'Skip', 'Invite your team');
  await press(page, 'Skip', 'Your LMS is ready');
  const notYet = page.getByText('Your logo and color may not be saved yet.');
  await atEverySize(page, () => expect(notYet).toBeVisible());
  await page.getByRole('button', { name: 'Save again' }).click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  await expect(heading(page)).toBeFocused();
  await expect(notYet).toHaveCount(0);
  await page.goto('/admin/brand');
  await page.getByRole('main').getByRole('button', { name: 'Change Logo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reset: use the original logo' })).toBeVisible();
});
