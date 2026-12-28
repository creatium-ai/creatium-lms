import { type WebsiteBrand } from '@open-lms/contracts';
import { logoColor } from './logo-color.js';
import { colorsOf } from './colors.js';
import { cornersOf } from './corners.js';
import { MOST_RULES, rulesOf, variablesOf } from './css.js';
import { PAINTS } from './evidence.js';
import { fontsOf } from './fonts.js';
import { pageOf } from './page.js';
import { pickPictures } from './pick-pictures.js';
import { picturePlacesOf } from './picture-places.js';

/** Style sheets and `<style>` blocks of one website, in order. */
export interface Sheets {
  texts: readonly string[];
  themeColor?: string;
}

/** For all of them together. Far more is no style sheet of a website. */
export const MOST_CSS = 3_000_000;

const OTHERS = new Set(['font', 'font-family', 'border-radius']);
/** The rest of a style sheet is not kept while it is read. */
const isWanted = (name: string): boolean =>
  name.startsWith('--') || PAINTS.has(name) || OTHERS.has(name);

/** Keep colors offered as dots even when none is strong enough to apply. */
const isBrand = ({ colors, strongest, headingFont, bodyFont }: WebsiteBrand): boolean =>
  colors.main !== null || strongest.length > 0 || headingFont !== null || bodyFont !== null;

function brandOf({ texts, themeColor }: Sheets): WebsiteBrand | null {
  let left = MOST_CSS;
  let most = MOST_RULES;
  const rules = texts.flatMap((text) => {
    const read = text.slice(0, left);
    left -= read.length;
    const found = rulesOf(read, { isWanted, most });
    most -= found.reduce((sum, { sets }) => sum + sets.length, 0);
    return found;
  });
  const styles = { rules, variables: variablesOf(rules), themeColor };
  const brand = { ...colorsOf(styles), ...fontsOf(styles), corners: cornersOf(styles) };
  return isBrand(brand) ? brand : null;
}

/**
 * All reading of what a website sent. Its text may be made to take very long, so these run in
 * `inChild` and never in the process that answers requests.
 */
export const JOBS = {
  page: pageOf,
  logoColor,
  brand: brandOf,
  places: picturePlacesOf,
  pictures: pickPictures,
} satisfies Record<string, (given: never) => unknown>;

/** The server takes no larger answer than this, in characters or bytes. */
export const MOST_FOUND: Readonly<Record<keyof typeof JOBS, number>> = {
  page: 1_100_000,
  logoColor: 16,
  brand: 10_000,
  places: 1_000_000,
  pictures: 6_000_000,
};

const ENTRY = 8;

/** How large an answer is. It is a tree of lists, texts and numbers. */
export function sizeOf(found: unknown): number {
  if (typeof found === 'string') {
    return found.length;
  }
  if (typeof found !== 'object' || found === null) {
    return ENTRY;
  }
  return Object.entries(found).reduce(
    (sum, [name, value]) => sum + name.length + sizeOf(value),
    ENTRY,
  );
}

export type Job = keyof typeof JOBS;
export type Given<J extends Job> = Parameters<(typeof JOBS)[J]>[0];
export type Found<J extends Job> = ReturnType<(typeof JOBS)[J]>;
/** Undefined when no result came back. A timeout rejects with TookTooLong. */
export type RunJob = <J extends Job>(job: J, given: Given<J>) => Promise<Found<J> | undefined>;
