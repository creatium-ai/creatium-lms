import { type WebsiteBrand } from '@open-lms/contracts';
import { type Fetch } from '../lti/tool-fetch.js';
import { inChild } from './in-child.js';
import { MOST_CSS, type RunJob } from './jobs.js';
import { LIMITS, websiteReader } from './website-files.js';

/** The texts in order, up to `most` characters together. */
function firstOf(texts: readonly string[], most: number): string[] {
  let left = most;
  return texts.map((text) => {
    const kept = text.slice(0, left);
    left -= kept.length;
    return kept;
  });
}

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
  const file = await read(website, 'text/html', LIMITS.pageBytes);
  const page = file && (await run('page', { url: file.url.href, text: file.text }));
  if (!page) {
    return null;
  }
  const sheets = await Promise.all(
    page.sheets.map((sheet) => read(new URL(sheet), 'text/css', LIMITS.sheetBytes)),
  );
  const texts = firstOf([...sheets.map((sheet) => sheet?.text ?? ''), page.style], MOST_CSS);
  return (await run('brand', { texts, themeColor: page.themeColor })) ?? null;
}
