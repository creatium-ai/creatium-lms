import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';

/** The name of a look in the file of a picture, and its theme. */
export const LOOKS = [
  { look: 'atlas', theme: 'atlas' },
  { look: 'room', theme: 'studio' },
] as const;

export type Look = (typeof LOOKS)[number]['look'];

/** One card of a person's settings. On a phone Atlas shows its name, and the card once pressed. */
export async function settingsCard(page: Page, look: Look, name: string): Promise<Locator> {
  const main = page.getByRole('main');
  await page.goto('/settings');
  if (look === 'atlas' && test.info().project.name === 'phone') {
    const row = main.getByRole('button', { name, exact: true });
    await row.click();
    await expect(row).toHaveAttribute('aria-expanded', 'true');
  }
  const card = main.getByRole('region', { name, exact: true });
  await expect(card).toBeVisible();
  return card;
}
