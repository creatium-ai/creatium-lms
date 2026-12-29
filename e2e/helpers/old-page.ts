import type { Page } from '@playwright/test';
import { SIZES } from './sizes';

const WIDTHS: readonly number[] = [390, 844, 768, 1440];
/** A phone, the same one on its side, a tablet and a desktop. */
export const SHOWN_AT = SIZES.filter(({ width }) => WIDTHS.includes(width));

const ACTION = 'next-action';
/** Formed like the id of an action, and of none that any build has. */
const UNKNOWN = `40${'0'.repeat(40)}`;
/** The page asks for something that the server does not know, whatever is open on it. */
export const askInVain = (page: Page): Promise<number> =>
  page.evaluate(
    async ([name, id]) =>
      (await fetch(window.location.href, { method: 'POST', headers: { [name]: id } })).status,
    [ACTION, UNKNOWN] as const,
  );

/** Every time this page reads itself again from now on. Next.js marks such a request. */
export function readsAgain(page: Page): string[] {
  const reads: string[] = [];
  page.on('request', (request) => {
    const headers = request.headers();
    const isAhead = headers['next-router-prefetch'] !== undefined;
    if (headers.rsc !== undefined && headers[ACTION] === undefined && !isAhead) {
      reads.push(request.url());
    }
  });
  return reads;
}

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
