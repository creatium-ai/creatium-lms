import type { APIRequestContext, Page } from '@playwright/test';
import { expect } from '../../../fixtures/test';
import { addonAt, chooseAddonFile } from '../../../helpers/add-on-file';
import { controlOutsideTools } from '../../../helpers/outside-tools-api';

export const TOOLS_PATH = '/admin/settings/outside-tools';
export const QUIZ = 'Quiz by Example';
export const QUIZ_HOST = 'quiz.example.org';
export const LAB = 'Practice lab';
export const LAB_HOST = 'lab.example.org';

/** The file of a second add-on, of another maker. */
export const labFile = (): string =>
  JSON.stringify({ ...(JSON.parse(addonAt(LAB_HOST)) as object), client_name: LAB });

/** Opens the outside tools of a server that takes add-ons. */
export async function openTools(
  page: Page,
  request: APIRequestContext,
  token: string,
): Promise<void> {
  await controlOutsideTools(request, token, 'takes_addons');
  await page.goto(TOOLS_PATH);
}

/** Chooses the file of a new add-on, up to the page that asks what it may know. */
export async function askOf(page: Page, file: string): Promise<void> {
  await page.getByRole('button', { name: 'Add from a file' }).click();
  await chooseAddonFile(page, file);
  await expect(page.getByRole('dialog').getByText(/^Made by Example Learning/)).toBeVisible();
}

/** Adds it with only the name of a learner allowed. */
export async function install(page: Page, file: string): Promise<void> {
  const dialog = page.getByRole('dialog');
  await askOf(page, file);
  await dialog.getByRole('checkbox', { name: 'Name', exact: true }).check();
  await dialog.getByRole('button', { name: 'Add tool' }).click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);
}

export const rowOf = (page: Page, name: string) =>
  page.getByRole('list', { name: 'Outside tools' }).getByRole('listitem').filter({ hasText: name });

/** Picks one line from the menu of a tool. */
export async function pick(page: Page, name: string, what: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: what, exact: true }).click();
}
