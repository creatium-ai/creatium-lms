import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { loseAnswers } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

const PATH = '/admin/settings/connectors';
const NAMES = ['OneDrive', 'Outlook Calendar', 'Salesforce', 'HubSpot'];

/** On how many lines each word of a name is drawn. A word broken in two is on two. */
const linesOfWords = (name: Locator): Promise<number[]> =>
  name.evaluate(async (element) => {
    await document.fonts.ready;
    const text = element.firstChild!;
    return [...text.textContent!.matchAll(/\S+/g)].map(({ 0: word, index }) => {
      const range = document.createRange();
      range.setStart(text, index);
      range.setEnd(text, index + word.length);
      return new Set([...range.getClientRects()].map(({ top }) => top)).size;
    });
  });

test.describe('the connectors learners may use', () => {
  test.skip(noMockApi, 'signs in through the mock API');

  test('an admin connects one from its card and removes another', async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    const button = (name: string) => shell.main.getByRole('button', { name, exact: true });
    const actions = (name: string) => button(`Actions for ${name}`);
    await signInAs('admin');
    await shell.openShell(PATH);
    await expect(shell.heading('Connectors')).toBeVisible();
    await expect(actions('Salesforce')).toBeVisible();
    await expect(actions('Google Drive')).toBeHidden();
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);

    await test.step('adds Google Drive with the company app', async () => {
      const cards = shell.main.getByRole('list', { name: 'Connectors' });
      await expect(cards.getByRole('button', { name: /^Connect / })).toHaveCount(9);
      await button('Connect Google Drive').click();
      const dialog = page.getByRole('dialog', { name: 'Connect Google Drive' });
      await expect(dialog.getByRole('button', { name: 'Copy address' })).toBeVisible();
      await dialog.getByLabel('Client ID').fill('example-client');
      await dialog.getByLabel('Client secret').fill('example-word');
      await expectNoA11yViolations(page);
      await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
      await expect(
        shell.main.getByText(
          'Google Drive is added. Connect your own account to check that it works.',
        ),
      ).toBeVisible();
      await expect(actions('Google Drive')).toBeVisible();
      await expect(shell.main.getByRole('status')).toBeFocused();
      await expect(shell.heading('Connectors')).toBeVisible();
    });

    await test.step('connects Linear with one press, through the ready-made app', async () => {
      await button('Connect Linear').click();
      await expect(
        shell.main.getByText('Linear is added. Connect your own account to check that it works.'),
      ).toBeVisible();
      await expect(button('Turn off Linear')).toBeVisible();
      await expect(page.getByRole('dialog')).toBeHidden();
      await button('Use your own apps').click();
      await expect(button('Use own app for Linear')).toBeVisible();
      await expectNoA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await button('Use the ready-made apps').click();
    });

    await test.step('removes Salesforce after reading who loses it', async () => {
      await actions('Salesforce').click();
      await page.getByRole('menuitem', { name: 'Remove' }).click();
      const question = page.getByRole('alertdialog');
      await expect(question).toContainText('3 people will be disconnected');
      await expectNoA11yViolations(page);
      await question.getByRole('button', { name: 'Remove', exact: true }).click();
      await expect(shell.main.getByText('Salesforce is removed.')).toBeVisible();
      await expect(shell.main.getByRole('status')).toBeFocused();
      await page.waitForLoadState('networkidle');
      await page.reload();
      await expect(actions('Google Drive')).toBeVisible();
      await expect(actions('Salesforce')).toBeHidden();
    });
  });

  test('the names stay whole words, also on the narrowest phone', async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await signInAs('admin');
    await shell.openShell(PATH);
    const cards = shell.main.getByRole('list', { name: 'Connectors' }).getByRole('listitem');
    for (const width of [320, 340, 360, 390]) {
      await page.setViewportSize({ width, height: 740 });
      for (const name of NAMES) {
        const lines = await linesOfWords(cards.getByText(name, { exact: true }));
        expect(lines, `${name} at ${width}`).toEqual(lines.map(() => 1));
      }
      await expectNoHorizontalOverflow(page);
    }
  });

  test('a save whose answer is lost may have been made', async ({ page, signInAs }) => {
    const shell = new AdminShellPage(page);
    await signInAs('admin');
    await shell.openShell(PATH);
    await shell.main.getByRole('button', { name: 'Connect Google Drive', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Connect Google Drive' });
    await dialog.getByLabel('Client ID').fill('example-client');
    await dialog.getByLabel('Client secret').fill('example-word');
    await loseAnswers(page, PATH);
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('may or may not have been saved');
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);

    await page.reload();
    const actions = shell.main.getByRole('button', { name: 'Actions for Google Drive' });
    await expect(actions).toBeVisible();
  });

  test('closing the form after no answer shows what was saved, and keeps the keyboard there', async ({
    page,
    signInAs,
  }) => {
    const shell = new AdminShellPage(page);
    const button = (name: string) => shell.main.getByRole('button', { name, exact: true });
    const dialog = page.getByRole('dialog');
    const saveWithoutAnswer = async (save: string) => {
      const answerAgain = await loseAnswers(page, PATH);
      await dialog.getByLabel('Client ID').fill('example-client');
      await dialog.getByLabel('Client secret').fill('example-word');
      await dialog.getByRole('button', { name: save, exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await answerAgain();
      const readAgain = page.waitForResponse((answer) => answer.url().includes(`${PATH}?_rsc`));
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await readAgain;
      await expect(dialog).toBeHidden();
    };
    await signInAs('admin');
    await shell.openShell(PATH);

    await test.step('one that was there: its button is still there', async () => {
      await button('Actions for Salesforce').click();
      await page.getByRole('menuitem', { name: 'Edit' }).click();
      await saveWithoutAnswer('Save');
      await expect(button('Actions for Salesforce')).toBeFocused();
    });

    await test.step('a new one: its button is another by now', async () => {
      await button('Connect Google Drive').click();
      await saveWithoutAnswer('Connect');
      await expect(button('Actions for Google Drive')).toBeFocused();
      await expect(button('Connect Google Drive')).toHaveCount(0);
    });
  });
});
