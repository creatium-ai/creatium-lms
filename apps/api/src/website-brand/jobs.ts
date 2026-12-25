import { type WebsiteBrand } from '@open-lms/contracts';
import { colorsOf } from './colors.js';
import { cornersOf } from './corners.js';
import { rulesOf, variablesOf } from './css.js';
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
const MOST_CSS = 3_000_000;

/** A page without a color or a font of its own shows no brand, such as one that refuses us. */
const isBrand = ({ colors, headingFont, bodyFont }: WebsiteBrand): boolean =>
  colors.main !== null || headingFont !== null || bodyFont !== null;

function brandOf({ texts, themeColor }: Sheets): WebsiteBrand | null {
  let left = MOST_CSS;
  const rules = texts.flatMap((text) => {
    const read = text.slice(0, left);
    left -= read.length;
    return rulesOf(read);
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
  brand: brandOf,
  places: picturePlacesOf,
  pictures: pickPictures,
} satisfies Record<string, (given: never) => unknown>;

export type Job = keyof typeof JOBS;
export type Given<J extends Job> = Parameters<(typeof JOBS)[J]>[0];
export type Found<J extends Job> = ReturnType<(typeof JOBS)[J]>;
/** Undefined: it took too long or too much memory. */
export type RunJob = <J extends Job>(job: J, given: Given<J>) => Promise<Found<J> | undefined>;
