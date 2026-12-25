import { type WebsiteBrand } from '@open-lms/contracts';
import { type Fetch } from '../lti/tool-fetch.js';
import { inWorker } from './in-worker.js';
import { type RunJob } from './jobs.js';
import { LIMITS, websiteReader } from './website-files.js';

/**
 * What a website looks like, from the page and the style sheets it links. No script of it runs, so
 * a page that is only made by scripts says little. Nothing of it is kept. `run`: for tests.
 */
export async function readBrand(
  fetch: Fetch,
  website: URL,
  run: RunJob = inWorker,
): Promise<WebsiteBrand | null> {
  const read = websiteReader(fetch);
  const file = await read(website, 'text/html', LIMITS.pageBytes);
  const page = file && (await run('page', { url: file.url.href, text: file.text }));
  if (!page) {
    return null;
  }
  const sheets = await Promise.all(
    page.sheets
      .slice(0, LIMITS.sheets)
      .map((sheet) => read(new URL(sheet), 'text/css', LIMITS.sheetBytes)),
  );
  const texts = [...sheets.map((sheet) => sheet?.text ?? ''), ...page.styles];
  return (await run('brand', { texts, themeColor: page.themeColor })) ?? null;
}
