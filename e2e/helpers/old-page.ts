import type { Page } from '@playwright/test';

const ACTION = 'next-action';
/** Formed like the id of an action, and of none that any build has. */
const UNKNOWN = `40${'0'.repeat(40)}`;
const GONE = '/_next/static/chunks/of-the-build-before.js';
const SCRIPTS = '**/_next/static/chunks/*.js*';

/**
 * From now on the server does not know what this page asks it to do, as after an update: every
 * build gives its actions new ids. The server's answer is its own.
 */
export const loseActions = (page: Page): Promise<unknown> =>
  page.route('**', (route) => {
    const headers = route.request().headers();
    return headers[ACTION] === undefined
      ? route.fallback()
      : route.continue({ headers: { ...headers, [ACTION]: UNKNOWN } });
  });

/**
 * Scripts that this page did not load yet are gone, as those of the build before an update are.
 * The server says so itself, for a name that it does not know. Gives back what ends that.
 */
export async function loseScripts(page: Page): Promise<() => Promise<void>> {
  await page.route(SCRIPTS, (route) =>
    route.continue({ url: new URL(GONE, route.request().url()).href }),
  );
  return () => page.unroute(SCRIPTS);
}

/** Nothing answers when this page asks for one more script. Gives back what ends that. */
export async function cutScripts(page: Page): Promise<() => Promise<void>> {
  await page.route(SCRIPTS, (route) => route.abort());
  return () => page.unroute(SCRIPTS);
}
