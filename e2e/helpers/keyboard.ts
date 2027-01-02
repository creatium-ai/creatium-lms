import { expect, type Locator, type Page } from '@playwright/test';

/** More than any page needs from its top. A control further away is as good as out of reach. */
const MOST_PRESSES = 60;

/** Presses Tab until the control has the focus, as somebody without a mouse does. */
export async function tabUntil(page: Page, control: Locator): Promise<void> {
  await expect(control).toBeVisible();
  for (let presses = 0; presses < MOST_PRESSES; presses += 1) {
    if (await control.evaluate((one) => one === document.activeElement)) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  await expect(control, 'reached with Tab').toBeFocused();
}

/** Goes to the control with Tab and presses Enter on it. */
export async function enterOn(page: Page, control: Locator): Promise<void> {
  await tabUntil(page, control);
  await page.keyboard.press('Enter');
}
