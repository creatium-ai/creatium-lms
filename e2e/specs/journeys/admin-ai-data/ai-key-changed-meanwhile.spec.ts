import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlAiProviders } from '../../../helpers/ai-provider-api';
import { loseAnswers } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';

const AI_PATH = '/admin/settings/ai';
const AZURE = 'azure_openai';
const OLD = { endpoint: 'https://old.openai.azure.com', model: 'first', key: 'test-key-0001' };
const NEW = { endpoint: 'https://new.openai.azure.com', model: 'second', key: 'test-key-0002' };
const MINE = 'test-key-0003';
const TOLD = 'What is saved here was changed after you opened this page. It may have been you';

test.skip(noMockApi, 'signs in through the mock API');

const main = (page: Page) => page.getByRole('main');
const press = (page: Page, name: string) => main(page).getByRole('button', { name }).click();
const field = (page: Page, name: string) => main(page).getByLabel(name, { exact: true });
const told = (page: Page) => main(page).getByRole('alert').filter({ hasText: TOLD });

test('a key another admin replaced meanwhile is not replaced or removed unseen', async ({
  page,
  signInAs,
  request,
}) => {
  const token = await signInAs('it-admin');
  const elsewhere = (body: typeof OLD) =>
    controlAiProviders(request, token, { provider: AZURE, body });
  await elsewhere(OLD);
  await page.goto(AI_PATH);
  await expect(field(page, 'Azure endpoint')).toHaveValue(OLD.endpoint);

  await test.step('a new key from the old page', async () => {
    await press(page, 'Replace');
    await field(page, 'New API key').fill(MINE);
    await elsewhere(NEW);
    await press(page, 'Save');
    await expect(told(page)).toBeInViewport();
    await expect(main(page).getByText('In use. Saved, ends in 0002')).toBeVisible();
    await expect(field(page, 'Azure endpoint')).toHaveValue(NEW.endpoint);
    await expect(field(page, 'Deployment name')).toHaveValue(NEW.model);
    await expect(field(page, 'New API key')).toHaveValue(MINE);
    await expectSound(page);
  });

  await test.step('the same again, now that the page shows the newer one', async () => {
    await press(page, 'Save');
    await expect(main(page).getByText('In use. Saved, ends in 0003')).toBeVisible();
    await expect(field(page, 'Azure endpoint')).toHaveValue(NEW.endpoint);
    await expect(told(page)).toHaveCount(0);
  });

  await test.step('a removal from a page that is old again', async () => {
    await elsewhere(OLD);
    await press(page, 'Remove key');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove key' }).click();
    await expect(told(page)).toContainText('It was not removed');
    await expect(main(page).getByText('In use. Saved, ends in 0001')).toBeVisible();
  });
});

test('a save whose answer was lost is not put on somebody else', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto(AI_PATH);
  await field(page, 'API key').fill(MINE);
  const answerAgain = await loseAnswers(page, AI_PATH);
  await press(page, 'Save');
  await expect(main(page).getByRole('alert')).toBeVisible();
  await answerAgain();

  await press(page, 'Save');
  await expect(told(page)).toBeVisible();
  await expect(main(page).getByText('In use. Saved, ends in 0003')).toBeVisible();
  await expect(field(page, 'New API key')).toHaveValue(MINE);
  await press(page, 'Save');
  await expect(main(page).getByText('Saved.', { exact: true })).toBeVisible();
});
