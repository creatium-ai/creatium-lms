import { type WebsiteBrand } from '@open-lms/contracts';
import { type Fetch } from '../lti/tool-fetch.js';
import { inChild } from './in-child.js';
import { MOST_CSS, type RunJob } from './jobs.js';
import { TookTooLong } from './turns.js';
import { deadline, readText, websiteReader, type ReadFile } from './website-files.js';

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
 * a page that is only made by scripts says little. Nothing of it is kept.
 */
async function brandAt(read: ReadFile, website: URL, run: RunJob): Promise<WebsiteBrand | null> {
  const file = await readText(read, website, 'text/html');
  const page = file && (await run('page', { url: file.url.href, text: file.text }));
  if (!page) {
    return null;
  }
  const sheets = await Promise.all(
    page.sheets.map((sheet) => readText(read, new URL(sheet), 'text/css')),
  );
  const texts = firstOf([...sheets.map((sheet) => sheet?.text ?? ''), page.style], MOST_CSS);
  return (await run('brand', { texts, themeColor: page.themeColor })) ?? null;
}

/** `signal` ends the reading. `run`: for tests. */
export async function readBrand(
  fetch: Fetch,
  website: URL,
  run: RunJob = inChild,
  signal: AbortSignal = deadline(),
): Promise<WebsiteBrand | null> {
  const brand = await brandAt(websiteReader(fetch, signal), website, run);
  if (!brand && signal.aborted) {
    throw new TookTooLong();
  }
  return brand;
}
