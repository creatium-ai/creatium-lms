import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { controlPeople } from '../../../helpers/people-api';

const PATH = '/admin/settings/email';
const ACCOUNT = 'courses@example.org';
const PASSWORD = 'only for the mock';

/** The email settings as one of two admins has them open. */
const formOn = (page: Page) => {
  const main = page.getByRole('main');
  const field = (name: string) => main.getByLabel(name, { exact: true });
  const button = (name: string) => main.getByRole('button', { name, exact: true });
  return {
    page,
    field,
    button,
    said: main.getByRole('status'),
    warning: main.getByRole('alert'),
    open: () => page.goto(PATH),
    provider: (name: string) => main.getByRole('radio', { name }),
  };
};

test('two admins with the email settings open do not write over each other unseen', async ({
  page,
  context,
  signInAs,
  request,
}) => {
  test.slow();
  const token = await signInAs('it-admin');
  await controlPeople(request, token, { op: 'mail', mode: 'not_configured' });
  const mine = formOn(page);
  await mine.open();
  await mine.field('Email address').fill(ACCOUNT);
  await mine.field('App password').fill(PASSWORD);
  await mine.button('Save').click();
  await expect(mine.said).toContainText('Saved.');

  const theirs = formOn(await context.newPage());
  await theirs.open();
  await theirs.field('Sender name').fill('Their school');
  await theirs.field('Sender address').fill('new@example.org');
  await theirs.button('Save').click();
  await expect(theirs.said).toContainText('Saved.');

  await test.step('mine is not saved over theirs, and says what is there now', async () => {
    await mine.field('Sender name').fill('My school');
    await mine.button('Save').click();
    await expect(mine.warning).toContainText('so nothing was saved');
    await expect(mine.warning).toContainText('Sender name is now “Their school”.');
    await expect(mine.warning).toContainText('The other changes are in the form too.');
    await expect(mine.field('Sender name')).toHaveValue('My school');
    await expect(mine.field('Sender address')).toHaveValue('new@example.org');
    await atEverySize(page, async () => {
      await expect(mine.warning).toBeVisible();
    });
  });

  await test.step('saving again is the decision, and keeps the rest of theirs', async () => {
    await mine.button('Save').click();
    await expect(mine.said).toContainText('Saved.');
    await mine.open();
    await expect(mine.field('Sender name')).toHaveValue('My school');
    await expect(mine.field('Sender address')).toHaveValue('new@example.org');
  });

  await test.step('their page tests and removes nothing that it did not show', async () => {
    await theirs.button('Send me a test email').click();
    await expect(theirs.warning).toContainText('so no test email was sent');
    await expect(theirs.field('Sender name')).toHaveValue('My school');
    await mine.provider('Microsoft 365').click();
    await mine.field('Email address').fill(ACCOUNT);
    await mine.field('App password').fill(PASSWORD);
    await mine.button('Save').click();
    await expect(mine.said).toContainText('Saved.');
    await theirs.button('Remove').click();
    const confirm = theirs.page.getByRole('alertdialog').getByRole('button', { name: 'Remove' });
    await confirm.click();
    await expect(theirs.warning).toContainText('so nothing was removed');
    await expect(theirs.provider('Microsoft 365')).toBeChecked();
  });
});
