import type { Page } from '@playwright/test';

/**
 * What a page sends to `path` arrives and is done, but something on the way back answers with a
 * page of its own. Gives back a function that lets answers through again.
 */
export async function loseAnswers(page: Page, path: string): Promise<() => Promise<void>> {
  const address = `**${path}`;
  await page.route(address, async (route) => {
    if (route.request().method() !== 'POST') {
      return route.continue();
    }
    await route.fetch();
    return route.fulfill({ contentType: 'text/html', body: '' });
  });
  return () => page.unroute(address);
}
