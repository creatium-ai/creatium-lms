import { MOST_STRONGEST, type WebsiteBrand } from '@open-lms/contracts';
import { type Fetch } from '../lti/tool-fetch.js';
import { inChild } from './in-child.js';
import { MOST_CSS, type RunJob } from './jobs.js';
import { MOST } from './page.js';
import { SVG } from './pick-pictures.js';
import { LOGO_BYTES } from './read-pictures.js';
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

async function logoFallback(
  read: ReadFile,
  run: RunJob,
  file: { url: URL; text: string },
  sheets: number,
) {
  const places = await run('places', { url: file.url.href, text: file.text });
  const logos = places?.logos ?? [];
  const inline = logos.filter((place) => 'svg' in place);
  const links = logos
    .filter((place) => 'url' in place)
    .filter(({ url }) => /\.svg$/i.test(new URL(url).pathname));
  // Use only unused file slots, under the same reader, deadline and SVG byte limit.
  const files = await Promise.all(
    links.slice(0, MOST.sheets - sheets).map(({ url }) => read(new URL(url), [SVG], LOGO_BYTES)),
  );
  const drawings = [
    ...inline,
    ...files.flatMap((one) => (one?.isWhole ? [{ bytes: one.bytes }] : [])),
  ];
  return drawings.length ? run('logoColor', drawings) : null;
}

/**
 * What a website looks like, from the page and the style sheets it links. No script of it runs, so
 * a page that is only made by scripts says little. Nothing of it is kept.
 */
async function brandAt(read: ReadFile, website: URL, run: RunJob): Promise<WebsiteBrand | null> {
  const file = await readText(read, website, 'text/html');
  if (!file) {
    return null;
  }
  const page = await run('page', { url: file.url.href, text: file.text });
  if (!page) {
    return null;
  }
  const sheets = await Promise.all(
    page.sheets.map((sheet) => readText(read, new URL(sheet), 'text/css')),
  );
  const texts = firstOf([...sheets.map((sheet) => sheet?.text ?? ''), page.style], MOST_CSS);
  const brand = await run('brand', { texts, themeColor: page.themeColor });
  if (brand === undefined || brand?.colors.main) {
    return brand ?? null;
  }
  const main = (await logoFallback(read, run, file, page.sheets.length)) ?? page.maskColor;
  if (!main) {
    return brand;
  }
  return withFallback(brand, main);
}

function withFallback(brand: WebsiteBrand | null, main: string): WebsiteBrand {
  const colors = brand?.colors ?? {
    second: null,
    accent: null,
    page: null,
    card: null,
    text: null,
  };
  return {
    headingFont: null,
    bodyFont: null,
    corners: null,
    ...brand,
    colors: { ...colors, main },
    strongest: [...new Set([main, ...(brand?.strongest ?? [])])].slice(0, MOST_STRONGEST),
  };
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
