import { expect, type Locator } from '@playwright/test';

/** What a message needs under it, so that it does not look cut off. */
const ROOM = 24;

/** On the screen with room to spare, and not under the row of tabs a phone has at its foot. */
export async function expectClearOfTabs(target: Locator): Promise<void> {
  const page = target.page();
  const tabs = page.locator('[data-phone-tabs]');
  await expect
    .poll(async () => {
      const box = await target.boundingBox();
      const bar = (await tabs.isVisible()) ? await tabs.boundingBox() : null;
      const foot = bar?.y ?? page.viewportSize()?.height ?? 0;
      return box !== null && box.y >= 0 && box.y + box.height + ROOM <= foot;
    })
    .toBe(true);
}
