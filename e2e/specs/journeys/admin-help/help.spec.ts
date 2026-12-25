import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { controlPeople } from '../../../helpers/people-api';

const HELP = 'help@example.com';
const main = (page: Page) => page.getByRole('main');
const rows = (page: Page) =>
  main(page).getByRole('region', { name: 'Your requests' }).getByRole('listitem');

async function ask(page: Page): Promise<void> {
  await main(page).getByRole('textbox', { name: 'Subject' }).fill('A course will not open');
  await main(page).getByRole('textbox', { name: 'Message' }).fill('It stays white.');
  await main(page).getByRole('button', { name: 'Send' }).click();
}

test('an admin asks a question from their account menu', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('helped-admin');
  await page.goto('/admin');
  await page.getByRole('button', { name: /Asha Rao/ }).click();
  await page.getByRole('menuitem', { name: 'Get help' }).click();
  await expect(main(page).getByRole('heading', { name: 'Get help', level: 1 })).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await atEverySize(page, async () => {
    await expect(main(page).getByRole('link', { name: /^Ask a question/ })).toBeVisible();
  });

  await main(page)
    .getByRole('link', { name: /^Ask a question/ })
    .click();
  await expect(main(page).getByText('Reply to asha@example.com')).toBeVisible();
  await atEverySize(page, async () => {
    await expect(main(page).getByRole('button', { name: 'Send' })).toBeVisible();
  });
  await ask(page);
  await expect(main(page).getByRole('heading', { name: 'Question sent' })).toBeFocused();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toContainText('A course will not open');
  await atEverySize(page, async () => {
    await expect(rows(page).first()).toBeVisible();
  });

  await main(page).getByRole('link', { name: 'Get help' }).click();
  await expect(rows(page)).toHaveCount(3);
});

test('a question that could not be emailed is kept, with the address', async ({
  page,
  signInAs,
  request,
}) => {
  test.slow();
  const token = await signInAs('helped-admin');
  await controlPeople(request, token, { op: 'mail', mode: 'failed' });
  await page.goto('/admin/help/ask');
  await ask(page);
  await expect(main(page).getByRole('heading', { name: 'Saved, but not sent' })).toBeFocused();
  await expect(main(page).getByRole('textbox', { name: 'Write to' })).toHaveValue(HELP);
  await expect(rows(page).first()).toContainText('Not sent');
  await atEverySize(page, async () => {
    await expect(main(page).getByRole('button', { name: 'Copy' })).toBeVisible();
  });
});

test('without email, the page gives the address to write to', async ({
  page,
  signInAs,
  request,
}) => {
  test.slow();
  const token = await signInAs('helped-admin');
  await controlPeople(request, token, { op: 'mail', mode: 'not_configured' });
  await page.goto('/admin/help');
  await expect(main(page).getByRole('textbox', { name: 'Write to' })).toHaveValue(HELP);
  await expect(main(page).getByRole('link', { name: /^Ask a question/ })).toHaveCount(0);
  await atEverySize(page, async () => {
    await expect(main(page).getByRole('button', { name: 'Copy' })).toBeVisible();
  });
});

test('an admin reads about paid support and asks for it', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('helped-admin');
  await page.goto('/admin/help');
  await main(page)
    .getByRole('link', { name: /^Paid support/ })
    .click();
  await expect(main(page).getByRole('heading', { name: 'Paid support', level: 1 })).toBeVisible();
  await expect(main(page).getByText('$10 a month')).toBeVisible();
  const talk = main(page).getByRole('link', { name: 'Talk to us' });
  await atEverySize(page, async () => {
    await expect(talk).toBeVisible();
  });
  await talk.click();
  await expect(main(page).getByRole('textbox', { name: 'Subject' })).toHaveValue('Paid support');
});
