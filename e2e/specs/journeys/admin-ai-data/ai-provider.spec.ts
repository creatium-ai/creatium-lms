import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlAiProviders } from '../../../helpers/ai-provider-api';
import { atEverySize } from '../../../helpers/every-size';
import { loseAnswers } from '../../../helpers/lose-answers';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';

const AI_PATH = '/admin/settings/ai';
// Made up. The mock API refuses a key that ends in 0000 when it is checked.
const BAD_KEY = 'test-key-0000';
const KEY = 'test-key-0001';
const SAVED = 'Saved, ends in 0001';

const main = (page: Page): Locator => page.getByRole('main');
const button = (page: Page, name: string): Locator => main(page).getByRole('button', { name });
const keyAlert = (page: Page): Locator =>
  main(page).getByRole('region', { name: 'OpenAI', exact: true }).getByRole('alert');
const keyField = (page: Page, name = 'API key'): Locator =>
  main(page).getByLabel(name, { exact: true });

async function open(page: Page): Promise<void> {
  await page.goto(AI_PATH);
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
}

test('an IT admin adds AI provider keys and chooses one', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  test.slow();
  const token = await signInAs('it-admin');
  await open(page);

  await test.step('a key is checked before it is saved', async () => {
    await expect(main(page).getByRole('heading', { level: 1, name: 'AI provider' })).toBeVisible();
    await expect(main(page).getByRole('radio')).toHaveCount(4);
    await expect(keyField(page)).toHaveAttribute('type', 'password');
    await keyField(page).fill(BAD_KEY);
    await button(page, 'Check key').click();
    await expect(keyAlert(page)).toContainText('refused this key');
    await button(page, 'Save').click();
    await expect(keyAlert(page)).toContainText('it was not saved');
    await expect(keyField(page)).toHaveValue(BAD_KEY);
    await atEverySize(page, async () => {
      await expect(button(page, 'Save')).toBeVisible();
    });
  });

  await test.step('a saved key is never on the page again', async () => {
    await keyField(page).fill(KEY);
    await button(page, 'Save').click();
    await expect(main(page).getByText(SAVED, { exact: true })).toBeVisible();
    await expect(keyField(page)).toHaveCount(0);
    expect(await page.content()).not.toContain(KEY);
    await page.reload();
    await expect(main(page).getByText(SAVED, { exact: true })).toBeVisible();
    expect(await page.content()).not.toContain(KEY);
    await button(page, 'Check key').click();
    await expect(main(page).getByText('The key works with this model.')).toBeVisible();
    if (isMobile) {
      await expectTouchTarget(button(page, 'Replace'), 'Replace');
    }
  });

  await test.step('a second provider can be put in use', async () => {
    await main(page).getByRole('radio', { name: 'Azure OpenAI', exact: true }).click();
    await main(page).getByLabel('Azure endpoint').fill('https://example.test');
    await main(page).getByLabel('Deployment name').fill('team-model');
    await keyField(page).fill('test-key-0002');
    await button(page, 'Save').click();
    await expect(main(page).getByText(/ends in openai.azure.com or/)).toBeVisible();
    await main(page).getByLabel('Azure endpoint').fill('https://acme.openai.azure.com');
    await button(page, 'Save').click();
    await button(page, 'Use this provider').click();
    await expect(main(page).getByText('In use. Saved, ends in 0002')).toBeVisible();
    await atEverySize(page, async () => {
      await expect(button(page, 'Replace')).toBeVisible();
    });
  });

  await test.step('a key is removed only after a question', async () => {
    await button(page, 'Remove key').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('AI features stop');
    await dialog.getByRole('button', { name: 'Remove key' }).click();
    await expect(keyField(page)).toBeVisible();
    await expect(main(page).getByText(/^In use/)).toHaveCount(0);
  });

  await test.step('an install without its key says whom to ask, and names no server setting', async () => {
    await controlAiProviders(request, token, { status: 'no_install_key' });
    await open(page);
    await expect(main(page).getByText(/Whoever runs your server can set that up/)).toBeVisible();
    await expect(main(page).getByText(/use your own account/)).toBeVisible();
    await expect(main(page)).not.toContainText(/[A-Z]+_[A-Z]+/);
    await expect(button(page, 'Save')).toHaveCount(0);
    // The OpenAI key saved above can still be taken away.
    await main(page).getByRole('radio', { name: 'OpenAI', exact: true }).click();
    await expect(button(page, 'Remove key')).toBeVisible();
    await atEverySize(page, async () => {
      await expect(button(page, 'Remove key')).toBeVisible();
    });
  });

  await test.step('a creator, who does not set up the platform, is told so', async () => {
    await signInAs('author');
    await open(page);
    await expect(
      main(page).getByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeVisible();
    await expect(main(page).getByRole('radio')).toHaveCount(0);
  });
});

test('a key whose removal got no answer is said to be removed on a second try', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await open(page);
  await keyField(page).fill(KEY);
  await button(page, 'Save').click();
  await expect(main(page).getByText(SAVED, { exact: true })).toBeVisible();
  const remove = async () => {
    await button(page, 'Remove key').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove key' }).click();
  };

  const answerAgain = await loseAnswers(page, AI_PATH);
  await remove();
  await expect(keyAlert(page)).toBeVisible();
  await expect(main(page).getByText(SAVED, { exact: true })).toBeVisible();

  await answerAgain();
  await remove();
  await expect(main(page).getByText('Removed.', { exact: true })).toBeVisible();
  await expect(keyAlert(page)).toHaveCount(0);
  await expect(keyField(page)).toBeVisible();
  await expect(button(page, 'Remove key')).toHaveCount(0);
  await expectSound(page);
});
