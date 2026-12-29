import type { Page } from '@playwright/test';

/**
 * What a page sends to `path` arrives and is done, but something on the way back answers with a
 * page of its own. Gives back a function that lets answers through again. With `count` only the
 * first so many are lost, and with `until` not before that has happened.
 */
export async function loseAnswers(
  page: Page,
  path: string,
  { count = Infinity, until }: { count?: number; until?: () => Promise<void> } = {},
): Promise<() => Promise<void>> {
  const address = `**${path}`;
  let lost = 0;
  await page.route(address, async (route) => {
    if (route.request().method() !== 'POST' || lost >= count) {
      return route.continue();
    }
    lost += 1;
    await route.fetch();
    await until?.();
    return route.fulfill({ contentType: 'text/html', body: '' });
  });
  return () => page.unroute(address);
}

/** What a page sends to `path` arrives and is done. Its answer waits until `letGo` is called. */
export async function holdAnswers(page: Page, path: string) {
  let letGo = (): void => undefined;
  const mayGo = new Promise<void>((resolve) => (letGo = resolve));
  let arrived = (): void => undefined;
  const isDone = new Promise<void>((resolve) => (arrived = resolve));
  await page.route(`**${path}`, async (route) => {
    if (route.request().method() !== 'POST') {
      return route.continue();
    }
    const response = await route.fetch();
    arrived();
    await mayGo;
    return route.fulfill({ response });
  });
  return { isDone, letGo };
}
