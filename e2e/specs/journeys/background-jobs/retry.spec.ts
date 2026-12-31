import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'Uses the mock API');

const settings = '/admin/settings';
const title = 'Background jobs';
const path = settings + '/jobs';

test('the server operator can retry the failed run by keyboard', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('it-admin');
  await page.goto(settings);
  const main = page.getByRole('main');
  await main.getByRole('link', { name: title }).click();
  await expect(page).toHaveURL(path);
  await expect(main.getByRole('heading', { name: title })).toBeVisible();
  const first = main.getByRole('listitem').first();
  await expect(first).toContainText('Course emails');
  await expect(first).toContainText('Failed');
  const retry = first.getByRole('button', { name: /Try again/ });
  await atEverySize(page, async () => {
    await expect(retry).toBeVisible();
    await expect(main.getByRole('button', { name: /Try again/ })).toHaveCount(1);
  });
  await retry.focus();
  await page.keyboard.press('Enter');
  const status = first.getByRole('status');
  const message = 'Will run again shortly';
  await expect(status).toHaveText(message);
  await expect(retry).toHaveCount(0);
  await page.reload();
  await expect(status).toHaveText(message);
});

test('a manager cannot open background jobs', async ({ page, signInAs }) => {
  await signInAs('manager');
  await page.goto(path);
  await expect(page.getByRole('heading', { name: /do not have access/ })).toBeVisible();
  await expect(page.getByRole('link', { name: title })).toHaveCount(0);
});
