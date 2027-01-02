import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';
import { expectReadableInitials } from './initials';
import { expectSound } from './sound';

export const COMMUNITY = '/learner/community';
export const button = (page: Page, name: string): Locator =>
  page.getByRole('button', { name, exact: true });

/** Presses until `shown` is there: right after a page has loaded, a press can still do nothing. */
export async function press(control: Locator, shown: Locator): Promise<void> {
  await expect(async () => {
    if (!(await shown.isVisible())) {
      await control.click({ timeout: 1000 });
    }
    await expect(shown).toBeVisible({ timeout: 1000 });
  }).toPass();
}

/**
 * What every screen owes, and that a control in `part` whose name is not its words has them in it.
 * Axe leaves that rule out unless it is asked for.
 */
export async function expectFine(page: Page, part = 'main'): Promise<void> {
  await expectSound(page);
  await expectReadableInitials(page);
  const axe = new AxeBuilder({ page }).include(part).withRules(['label-content-name-mismatch']);
  const { violations } = await axe.analyze();
  const found = violations.flatMap(({ nodes }) => nodes.map(({ html }) => html));
  expect(found, 'names without the words on the control').toEqual([]);
}

/** While a page streams in there is a hidden copy beside it, so only what is in the page counts. */
export async function expectEmpty(page: Page): Promise<void> {
  await expect(page.getByRole('main').getByText('Nothing here yet')).toHaveCount(1);
  await expect(page.getByRole('main').getByText('Nothing here yet')).toBeVisible();
}

/** An admin turns Community on for everybody in this test. */
export async function turnOn(page: Page): Promise<void> {
  await page.goto('/admin/settings/community');
  const isOn = page.getByRole('switch', { name: 'Community' });
  const question = page.getByRole('alertdialog');
  await press(isOn, question);
  await question.getByRole('button', { name: 'Turn on' }).click();
  await expect(isOn).toBeChecked();
}

/** Writes a post, which opens then. */
export async function write(
  page: Page,
  title: string,
  text: string,
  space = COMMUNITY,
): Promise<void> {
  await page.goto(space);
  const field = page.getByRole('textbox', { name: 'Title' });
  await press(button(page, 'New post'), field);
  await field.fill(title);
  await page.getByRole('textbox', { name: 'Text' }).fill(text);
  await button(page, 'Post').click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

export async function reply(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Your reply' }).fill(text);
  await button(page, 'Reply').click();
  await expect(page.getByRole('main').getByText(text)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toHaveValue('');
}

/** Reports what Mara wrote, or deletes what one wrote, and says yes to the question. */
export async function choose(page: Page, verb: 'Report' | 'Delete'): Promise<void> {
  const item = page.getByRole('menuitem', { name: verb });
  const whose = verb === 'Delete' ? 'what you wrote' : 'Mara Voss';
  await press(button(page, `Actions for ${whose}`), item);
  await item.click();
  const question = page.getByRole('alertdialog');
  await question.getByRole('button', { name: verb }).click();
  await expect(question).toHaveCount(0);
}
