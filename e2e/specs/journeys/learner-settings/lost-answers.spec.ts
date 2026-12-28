import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { change } from '../../../helpers/learning';
import { expectTouchTarget } from '../../../helpers/targets';
import { LearnerPage } from '../../../pages/learner-page';

const UNSURE = 'No answer came, so this may or may not be saved. Look again to find out.';
const CUT_OFF = /ERR_CONNECTION_RESET/;

/** What a page sends to `path` arrives and is done, but the connection is gone before the answer. */
async function cutOff(page: Page, path: string): Promise<void> {
  await page.route(`**/learner-api/me/${path}`, async (route) => {
    if (route.request().method() === 'GET') {
      return route.fallback();
    }
    await route.fetch();
    return route.abort('connectionreset');
  });
}

const nameField = (page: Page) =>
  page.getByRole('main').getByRole('textbox', { name: 'Your name' });

const more = ({ main }: LearnerPage) =>
  main.getByRole('button', { name: 'Google Drive', exact: true });
const coachSwitch = ({ main }: LearnerPage) =>
  main.getByRole('switch', { name: /Coaches and roleplays may use/ });

test.describe('Settings on a bad network', () => {
  test('a name being typed stays while the first read of an account runs', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting([/50\d/]);
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await change(request, token, { action: 'reading-connector' });
    await learner.open('/settings');
    await expect(learner.main.getByText('Reading')).toBeVisible();
    await learner.button('Edit your name').click();
    await nameField(page).fill('Mei Lin');
    await change(request, token, { action: 'fail-connectors', count: 1 });
    // Longer than the time between two looks.
    await page.waitForTimeout(8000);
    await expect(nameField(page)).toHaveValue('Mei Lin');

    await change(request, token, { action: 'connector-read' });
    await expect(learner.main.getByText('Reading')).toHaveCount(0, { timeout: 10_000 });
    await expect(nameField(page)).toHaveValue('Mei Lin');
  });

  test('shows the yes to coaches that is stored, or says that nobody knows', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting([/50\d/, CUT_OFF]);
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await change(request, token, { action: 'reading-connector' });
    await change(request, token, { action: 'connector-read' });
    await learner.open('/settings');
    await more(learner).click();
    const coaches = coachSwitch(learner);
    await expect(coaches).toBeChecked();
    await cutOff(page, 'connectors/google_drive/coaches');

    await coaches.click();
    await expect(coaches).not.toBeChecked();
    await expect(learner.main.getByText(/no longer use Google Drive/)).toBeVisible();

    await change(request, token, { action: 'fail-connectors', count: 1 });
    await coaches.click();
    await expect(learner.main.getByRole('alert').getByText(UNSURE)).toBeVisible();
    const again = learner.button('Look again');
    await expectTouchTarget(again, 'Look again');
    await expect(learner.main.getByText('Not known')).toBeVisible();

    // From off to a yes nobody knows of: one more press could mean either, so it sends nothing.
    const box = learner.main.getByRole('checkbox', { name: /Coaches and roleplays may use/ });
    let sent = 0;
    page.on('request', (one) => void (sent += one.url().endsWith('/coaches') ? 1 : 0));
    await box.click({ force: true });
    await box.press('Space');
    await expect(box).toBeChecked({ indeterminate: true });
    await expect(box).toBeFocused();
    expect(sent).toBe(0);
    await atEverySize(page, () => expect(again).toBeVisible());
    await again.click();
    await expect(coaches).toBeChecked();
    await expect(
      learner.main.getByText('Coaches and roleplays may use Google Drive.'),
    ).toBeVisible();
    await expect(again).toHaveCount(0);
    await coaches.click();
    await expect(coaches).not.toBeChecked();
    expect(sent).toBe(1);
  });

  test('goes on to Settings when the account was connected without an answer', async ({
    pageExpecting,
    signInAs,
  }) => {
    const page = await pageExpecting([CUT_OFF]);
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await learner.open('/settings');
    await cutOff(page, 'connectors/finish');
    await learner.button('Connect Google Drive').click();
    await expect(learner.main.getByText('Google Drive is connected.')).toBeVisible();
    await expect(learner.button('Disconnect Google Drive')).toBeVisible();
  });

  test('shows a name that was stored without an answer', async ({ pageExpecting, signInAs }) => {
    const page = await pageExpecting([CUT_OFF]);
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await learner.open('/settings');
    await learner.button('Edit your name').click();
    await cutOff(page, 'name');
    await nameField(page).fill('Mei Lin');
    await learner.main.getByRole('button', { name: 'Save' }).click();
    await expect(learner.main.getByRole('heading', { name: 'Mei Lin' })).toBeVisible();
    await expect(page.getByRole('banner').locator('summary')).toContainText('ML');
  });

  test('shows after Back what was changed in another window meanwhile', async ({
    page,
    context,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await change(request, token, { action: 'reading-connector' });
    await change(request, token, { action: 'connector-read' });
    await learner.open('/settings');
    await more(learner).click();
    await expect(coachSwitch(learner)).toBeChecked();
    await page.getByRole('link', { name: 'Courses' }).first().click();
    await expect(page).toHaveURL(/\/courses/);

    const other = new LearnerPage(await context.newPage());
    await other.open('/settings');
    await more(other).click();
    await coachSwitch(other).click();
    await expect(coachSwitch(other)).not.toBeChecked();

    await page.goBack();
    await more(learner).click();
    await expect(coachSwitch(learner)).not.toBeChecked();
  });
});
