import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { expectSound } from '../../../helpers/sound';
import { HOME_HEADING } from '../../../pages/admin-shell-page';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

// The page ignores a second press within 0.4 seconds, as a double tap.
const READ_MS = 500;
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

async function press(page: Page, name: string, next: string): Promise<void> {
  await page.waitForTimeout(READ_MS);
  await page.getByRole('button', { name, exact: true }).click();
  await expect(heading(page)).toHaveText(next);
  await expect(heading(page)).toBeFocused();
}

test('setup opens by itself, can be put off, and is finished in three steps', async ({
  page,
  signInAs,
}) => {
  await signInAs('new-admin');
  const first = await page.goto('/admin');
  await expect(page).toHaveURL('/admin/setup');
  // The server sends the browser on, so Home is never drawn for a moment.
  expect(first?.request().redirectedFrom()?.url()).toMatch(/\/admin$/);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL('/admin');
  const open = page.getByRole('link', { name: 'Open setup' });
  await open.click();

  await expect(heading(page)).toHaveText('Make it yours');
  await expectNoA11yViolations(page);
  await page.getByLabel('Company name').fill('North School');
  await page.getByRole('radio', { name: 'Black' }).check();
  await press(page, 'Continue', 'Start with a course');
  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoHorizontalOverflow(page);
  }
  await expectSound(page);
  await expectNoA11yViolations(page);
  await press(page, 'Continue', 'Invite your team');
  await expect(page.getByText('Separate emails with commas.')).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Emails' })
    .pressSequentially('jo@example.org, noah.berg@example.org');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Remove jo@example.org' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove noah.berg@example.org' })).toBeVisible();
  await expectNoA11yViolations(page);
  await page.goBack();
  await expect(heading(page)).toHaveText('Start with a course');
  await page.goForward();
  await press(page, 'Skip', 'Your LMS is ready');
  // The address keeps the sample course, so a reload still offers to open it.
  await expect(page).toHaveURL(/\/admin\/setup\?step=ready&course=[\w-]+$/);
  await expect(page.getByRole('link', { name: 'Open the sample course' })).toBeVisible();
  await expectSound(page);
  await expectNoA11yViolations(page);

  await page.getByRole('link', { name: 'Open my LMS' }).click();
  await expect(page.getByRole('heading', { name: HOME_HEADING })).toBeVisible();
  await expect(open).toHaveCount(0);
  await page.goto('/admin/courses');
  await expect(page.getByRole('main')).toContainText('A short welcome');
  await page.goto('/admin/settings/general');
  await expect(page.getByLabel('Company name')).toHaveValue('North School');
});

test('an unnamed install can preview a website on a phone and save it with Continue', async ({
  page,
  signInAs,
}) => {
  await signInAs('new-admin');
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/admin/setup');
  const address = page.getByRole('textbox', { name: 'Company website' });
  const read = page.getByRole('button', { name: 'Get my brand' });
  await expect(address).toBeVisible();
  await expectNoHorizontalOverflow(page);
  const field = await address.boundingBox();
  expect((await read.boundingBox())!.y).toBeGreaterThanOrEqual(field!.y + field!.height);
  await address.fill('sample.example');
  const logo = page.getByText('Logo', { exact: true });
  await expect(logo).toBeVisible();
  const before = await logo.boundingBox();
  await address.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Logo and colors added' })).toBeVisible();
  await expect(address).toHaveValue('sample.example');
  await expect(read).toBeVisible();
  expect(await logo.boundingBox()).toEqual(before);
  await expect(page.getByRole('button', { name: 'Change logo' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await press(page, 'Continue', 'Start with a course');
  await page.goto('/admin/brand');
  await expect(page.getByRole('button', { name: 'Main color, #B84B21' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Second color, #145A67' })).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`the brand of a website that is typed loads without a click, ${width} wide`, async ({
    page,
    signInAs,
  }) => {
    await signInAs('new-admin');
    await page.setViewportSize({ width, height: 900 });
    const asked: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/admin-api/website-brand')) {
        asked.push((request.postDataJSON() as { address: string }).address);
      }
    });
    await page.goto('/admin/setup');
    const address = page.getByRole('textbox', { name: 'Company website' });
    await address.pressSequentially('www.sample.example', { delay: 60 });
    await expect(
      page.getByRole('status').filter({ hasText: 'Logo and colors added' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Change logo' })).toBeVisible();
    await expect(address).toBeFocused();
    await address.blur();
    await page.waitForTimeout(1500);
    expect(asked).toEqual(['www.sample.example']);
    await expectNoHorizontalOverflow(page);
  });
}

test('who is invited in setup has the course that was picked there', async ({ page, signInAs }) => {
  await signInAs('new-admin');
  await page.goto('/admin/setup?step=content');
  await press(page, 'Continue', 'Invite your team');
  await expect(page.getByText('They also get the course “A short welcome”.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Emails' }).fill('jo@example.org');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(READ_MS);
  await page.getByRole('button', { name: 'Send invites' }).click();
  await expect(page.getByText('Invite sent')).toBeVisible();
  await press(page, 'Continue', 'Your LMS is ready');
  await page.getByRole('link', { name: 'Open the sample course' }).click();
  await new CoursesPage(page).openTab('People');
  await expect(page.getByRole('main')).toContainText('jo@example.org');
});

test('every step can be skipped with the keyboard', async ({ page, signInAs }) => {
  await signInAs('new-admin');
  await page.goto('/admin/setup');
  const titles = ['Start with a course', 'Invite your team', 'Your LMS is ready'];
  for (const title of titles) {
    await page.waitForTimeout(READ_MS);
    await page.getByRole('button', { name: 'Skip' }).focus();
    await page.keyboard.press('Enter');
    await expect(heading(page)).toHaveText(title);
    await expect(heading(page)).toBeFocused();
  }
});

test('someone who makes their own course finds it as the next thing to do', async ({
  page,
  signInAs,
}) => {
  await signInAs('new-admin');
  await page.goto('/admin/setup?step=content');
  await page.getByRole('radio', { name: 'Create a course' }).check();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Create a course' })).toBeChecked();
  await press(page, 'Continue', 'Invite your team');
  await press(page, 'Skip', 'Your LMS is ready');
  await page.getByRole('link', { name: 'Create my course' }).click();
  await expect(page).toHaveURL(/\/admin\/courses\/new/);
});

test('a company without email can set it up on the way, or skip it', async ({
  page,
  signInAs,
  request,
}) => {
  // The mock knows the mail settings only of an admin among its listed people.
  const token = await signInAs('it-admin');
  await controlPeople(request, token, { op: 'mail', mode: 'not_configured' });
  await page.goto('/admin/setup?step=content');
  await press(page, 'Skip', 'Send email from your company');
  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoHorizontalOverflow(page);
  }
  await expectSound(page);
  await expectNoA11yViolations(page);
  await press(page, 'Skip', 'Invite your team');
  await expect(page.getByText('You get a link to copy for each person.')).toBeVisible();
  await press(page, 'Back', 'Send email from your company');

  await page.getByLabel('Email address', { exact: true }).fill('courses@example.org');
  await page.getByLabel('App password', { exact: true }).fill('only for the mock');
  await page.getByRole('button', { name: 'Send me a test email' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Test email sent' })).toBeVisible();
  await press(page, 'Continue', 'Invite your team');
  await expect(page.getByText('They get an email with a link to join.')).toBeVisible();
});
