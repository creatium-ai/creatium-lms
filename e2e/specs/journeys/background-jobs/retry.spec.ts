import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'Uses the mock API');

const button = 'button';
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
  const rows = main.getByRole('listitem');
  const mail = rows.filter({ hasText: 'Outgoing email' });
  const imports = rows.filter({ hasText: 'Company imports' });
  await expect(mail).toContainText('Failed');
  const retry = mail.getByRole(button, { name: /Try again/ });
  await atEverySize(page, async () => {
    await expect(imports.getByText('Start or resume the company move')).toBeVisible();
    await expect(imports.getByRole(button)).toHaveCount(0);
    await expect(retry).toBeVisible();
    await expect(main.getByRole(button, { name: /Try again/ })).toHaveCount(1);
  });
  await retry.focus();
  await page.keyboard.press('Enter');
  const status = mail.getByRole('status');
  const message = 'Will run again shortly';
  await expect(status).toHaveText(message);
  await expect(status).toBeFocused();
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
