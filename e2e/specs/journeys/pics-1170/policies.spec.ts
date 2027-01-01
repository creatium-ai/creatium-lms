import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { openRow } from '../../../helpers/open-row';
import { acceptPolicy, changeWords, LOOKS, POLICY, publishPolicy } from './prepare';
import { takePicture } from './take-picture';

const PLACE = '/admin/settings/policies';
/** The web app believes for a minute that a person has nothing to accept. */
const A_MINUTE = 75_000;
const SOURCE = [
  '<h2>How we work</h2>',
  '<p>We treat each other and our customers <strong>fairly</strong>.</p>',
  '<ul><li>Speak up when something is not right.</li>',
  '<li>Keep what customers tell you private.</li></ul>',
].join('');

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.skip(noMockApi, 'signs in through the mock API');

test('a picture of the policy editor', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto(PLACE);
  await expect(page.getByText('No policies yet')).toBeVisible();
  await button(page, 'Add a policy').click();
  await page.getByRole('textbox', { name: 'Title' }).fill(POLICY);
  const text = page.getByRole('textbox', { name: 'Text' });
  await text.click();
  await text.evaluate((box, source) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', source);
    box.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  }, SOURCE);
  await expect(text.getByRole('heading', { name: 'How we work' })).toBeVisible();
  await expect(text.getByText('Keep what customers tell you private.')).toBeVisible();
  await takePicture(page, 'policy-1-editor', text);
});

test('a picture of the question before people are asked', async ({ page, request, signInAs }) => {
  const token = await signInAs('it-admin');
  const { id } = await publishPolicy({ request, token }, { mustAccept: false });
  await page.goto(`${PLACE}/${id}`);
  await expect(page.getByRole('textbox', { name: 'Text' })).toContainText('Speak up');
  await page.getByRole('switch', { name: 'People must accept this' }).click();
  await button(page, 'Save').click();
  const question = page.getByRole('dialog', { name: 'Ask people to accept this policy?' });
  await expect(question).toBeVisible();
  await takePicture(page, 'policy-4-asks-before-turning-on');
});

test('pictures of stopping a policy', async ({ page, request, signInAs }) => {
  const api = { request, token: await signInAs('it-admin') };
  const policy = await publishPolicy(api);
  await acceptPolicy(api, policy);
  await publishPolicy(api, { title: 'Travel and expenses', mustAccept: false });
  await page.goto(`${PLACE}/${policy.id}`);
  await expect(page.getByRole('textbox', { name: 'Text' })).toContainText('Speak up');
  await button(page, 'Stop using').click();
  const question = page.getByRole('alertdialog', { name: 'Stop using this policy?' });
  await expect(question).toBeVisible();
  await takePicture(page, 'stop-policy-1-question');

  await question.getByRole('button', { name: 'Stop using' }).click();
  await expect(page.getByText('1 person accepted it. Nobody is asked now.')).toBeVisible();
  await expect(question).toHaveCount(0);
  await takePicture(page, 'stop-policy-2-kept-to-read');

  await page.goto(PLACE);
  await expect(page.getByText('No longer used')).toBeVisible();
  await takePicture(page, 'stop-policy-3-list');
});

for (const { look, theme } of LOOKS) {
  // No other picture signs in as this learner, who would then be let in for a minute.
  test(`a picture of a policy to accept in ${look}`, async ({ page, request, signInAs }) => {
    test.setTimeout(2 * A_MINUTE);
    const token = await signInAs('it-admin');
    await pickTheme(request, token, theme);
    await publishPolicy({ request, token });
    await signInAs('learner');
    await expect(async () => {
      await page.goto('/courses');
      const title = page.getByRole('heading', { level: 1, name: 'Please read and accept' });
      await expect(title).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: A_MINUTE });
    await expect(page.getByText('Speak up when something is not right.')).toBeVisible();
    await takePicture(page, `policy-2-read-and-accept-${look}`);
  });

  test(`a picture of the policies of a person in ${look}`, async ({ page, request, signInAs }) => {
    const admin = { request, token: await signInAs('it-admin') };
    await pickTheme(request, admin.token, theme);
    const changed = await publishPolicy(admin);
    const other = await publishPolicy(admin, { title: 'Working from home' });
    const person = { request, token: await signInAs('modules-learner') };
    await acceptPolicy(person, changed);
    await acceptPolicy(person, other);
    await changeWords(admin, changed);
    await page.goto('/settings');
    await openRow(page, 'Policies', theme);
    const mine = page.getByRole('region', { name: 'Policies' });
    await expect(mine.getByText(/^Accepted an earlier version, /)).toBeVisible();
    await takePicture(page, `policy-3-accepted-an-earlier-version-${look}`, mine);
  });
}
