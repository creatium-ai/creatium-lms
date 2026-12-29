import { type WebsitePictures } from '@open-lms/contracts';
import { type Fetch } from '../lti/tool-fetch.js';
import { inChild } from './in-child.js';
import { type RunJob } from './jobs.js';
import { SVG, type Fetched } from './pick-pictures.js';
import { type PicturePlaces } from './picture-places.js';
import { TookTooLong } from './turns.js';
import { deadline, readText, websiteReader, type ReadFile } from './website-files.js';

export class UnreadableWebsite extends Error {}

/** Beside the home page. */
const MORE_PAGES = 2;
/** How many photos are asked for, to find the few that will do. */
const MOST_ASKED = 20;
/** So many at a time, until there are enough bytes to choose from. */
const AT_ONCE = 5;
const ENOUGH_BYTES = 8 * 1024 * 1024;
const PICTURE_BYTES = 1024 * 1024;
export const LOGO_BYTES = 300 * 1024;
const PICTURES = ['image/png', 'image/jpeg', 'image/webp'];
const NONE: WebsitePictures = { logos: [], photos: [] };

async function logoAt(
  read: ReadFile,
  place: PicturePlaces['logos'][number],
): Promise<Fetched['logos'][number]> {
  if ('svg' in place) {
    return place;
  }
  const file = await read(new URL(place.url), [SVG, ...PICTURES], LOGO_BYTES);
  return file?.isWhole ? { type: file.type, bytes: file.bytes, icon: place.icon } : undefined;
}

async function photosAt(read: ReadFile, places: readonly string[]): Promise<Uint8Array[]> {
  const photos: Uint8Array[] = [];
  let bytes = 0;
  for (let at = 0; at < MOST_ASKED && bytes < ENOUGH_BYTES; at += AT_ONCE) {
    const files = await Promise.all(
      places
        .slice(at, Math.min(at + AT_ONCE, MOST_ASKED))
        .map((place) => read(new URL(place), PICTURES, PICTURE_BYTES)),
    );
    const whole = files.flatMap((file) => (file?.isWhole ? [file.bytes] : []));
    photos.push(...whole);
    bytes += whole.reduce((sum, { length }) => sum + length, 0);
  }
  return photos;
}

/** The photos of all pages in turn, the first of each before the second of any. */
function inTurn(pages: readonly PicturePlaces[]): string[] {
  const longest = Math.max(...pages.map(({ photos }) => photos.length));
  const all = Array.from({ length: longest }, (_one, at) =>
    pages.flatMap(({ photos }) => photos.slice(at, at + 1)),
  );
  return [...new Set(all.flat())];
}

/** With nothing found though not everything was read, there may be more another time. */
function orLate(found: WebsitePictures, isPart: boolean): WebsitePictures {
  if (isPart && !found.icon && found.logos.length + found.photos.length === 0) {
    throw new TookTooLong();
  }
  return found;
}

/**
 * The logos and large photos of a website, from its home page and a page or two about the
 * company. They are handed to the admin's browser, which draws anew the ones that are chosen.
 * `signal` ends the reading. `run`: for tests.
 */
export async function readPictures(
  fetch: Fetch,
  website: URL,
  run: RunJob = inChild,
  signal: AbortSignal = deadline(),
): Promise<WebsitePictures> {
  const read = websiteReader(fetch, signal);
  const placesAt = async (address: string): Promise<PicturePlaces | undefined> => {
    const page = await readText(read, new URL(address), 'text/html');
    return page && run('places', { url: page.url.href, text: page.text });
  };
  const home = await placesAt(website.href);
  if (!home) {
    if (signal.aborted) {
      throw new TookTooLong();
    }
    throw new UnreadableWebsite();
  }
  const more = await Promise.allSettled(home.about.slice(0, MORE_PAGES).map(placesAt));
  const pages = [home, ...more.flatMap((page) => ('value' in page ? (page.value ?? []) : []))];
  const [logos, photos] = await Promise.all([
    Promise.all(home.logos.map((place) => logoAt(read, place))),
    photosAt(read, inTurn(pages)),
  ]);
  const found = (await run('pictures', { logos, photos })) ?? NONE;
  const isPart = signal.aborted || more.some(({ status }) => status === 'rejected');
  return orLate(found, isPart);
}
