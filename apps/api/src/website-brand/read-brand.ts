import { type WebsiteBrand } from '@open-lms/contracts';
import { type Fetch } from '../lti/tool-fetch.js';
import { inChild } from './in-child.js';
import { type RunJob } from './jobs.js';
import { LIMITS, readText, websiteReader } from './website-files.js';

/**
 * What a website looks like, from the page and the style sheets it links. No script of it runs, so
 * a page that is only made by scripts says little. Nothing of it is kept. `run`: for tests.
 */
export async function readBrand(
  fetch: Fetch,
  website: URL,
  run: RunJob = inChild,
): Promise<WebsiteBrand | null> {
  const read = websiteReader(fetch);
  const file = await readText(read, website, 'text/html');
  const page = file && (await run('page', { url: file.url.href, text: file.text }));
  if (!page) {
    return null;
  }
  const sheets = await Promise.all(
    page.sheets.slice(0, LIMITS.sheets).map((sheet) => readText(read, new URL(sheet), 'text/css')),
  );
  const texts = [...sheets.map((sheet) => sheet?.text ?? ''), ...page.styles];
  return (await run('brand', { texts, themeColor: page.themeColor })) ?? null;
}
