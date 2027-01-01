import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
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

test('a policy is published, accepted once and read again later', async ({ page, signInAs }) => {
  test.setTimeout(4 * A_MINUTE);
  await signInAs('it-admin');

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
    await expect(mine.getByText(/^Accepted /)).toBeVisible();
    await mine.getByRole('button', { name: /^Read/ }).click();
    await expect(page.getByRole('dialog', { name: POLICY })).toContainText('Be kind.');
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

const RICH = `<h2 style="color:#10515A">Working from home</h2><p>Everyone may work from home <b>two days</b> a week. <span style="background-color:#F3D28B">Agree the days with your manager first.</span></p><ul><li>Be online from <b>10 to 3</b></li><li>Keep your laptop locked</li><li>Read the <a href="https://example.org/security">security guide</a></li></ul><table><tr><th>Day</th><th>Where</th></tr><tr><td>Monday</td><td>Office</td></tr><tr><td>Friday</td><td><span style="color:#A4361F">Home</span></td></tr></table><p style="text-align:center"><i>Last changed in January.</i></p><script>alert(1)</script>`;
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600);
  await page.screenshot({ path: `pics/${name}.png`, fullPage: true });
};
test('pictures', async ({ page, signInAs }) => {
  test.setTimeout(4 * A_MINUTE);
  await signInAs('it-admin');
  await page.goto(PLACE);
  await press(page, 'Add a policy');
  await page.getByRole('textbox', { name: 'Title' }).fill('Working from home');
  await shot(page, '0-empty');
  await page.getByRole('textbox', { name: 'Text' }).click();
  await paste(page, RICH);
  await shot(page, '1-pasted');
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, '2-pasted-phone');
  await page.setViewportSize({ width: 1280, height: 800 });
  await press(page, 'Publish');
  await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
  await expect(page).toHaveURL(/policies\/[0-9a-f-]{36}$/);
  await signInAs('learner');
  await openUntilAsked(page, WANTED);
  await shot(page, '3-learner');
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, '4-learner-phone');
});
