import { MOST_STRONGEST, type WebsiteBrand } from '@open-lms/contracts';
import { contrast, READABLE } from '../mail/colour.js';
import { hslOf, hueGap, isColorful } from './color.js';
import {
  candidatesOf,
  groundsOf,
  namedColor,
  paintOf,
  buttonColor,
  type Candidate,
  type Styles,
} from './evidence.js';

type Colors = WebsiteBrand['colors'];

/** One mention somewhere is no brand: a color needs a name, or to be painted with. */
const LEAST_SCORE = 0.5;
/** Enough to be offered to a person, who knows better. */
const LEAST_OFFERED = 0.1;
/** Hues nearer than this look like one color in two shades. */
const FAR_HUES = 25;
/** The same hue may still be a second color when one is far lighter than the other. */
const FAR_SHADES = 0.3;
/** A color named second is the main one only when it says this much more than any other. */
const FAR_STRONGER = 1.5;
/** Lighter than this is a ground for words, so it is taken only when nothing else is there. */
const PALE = 0.82;
/** As dark as words are. */
const DARK = 0.35;

/** What Bootstrap 4 and 5 paint links and buttons with where a website sets nothing of its own. */
const BOOTSTRAP = new Set(['#007BFF', '#17A2B8', '#0D6EFD', '#0DCAF0']);

const PAGE = /^(body|html|:root)$/i;
const CARD = /^[.\w-]*\bcard$/i;
const GROUND = ['background', 'background-color'];

const isOther = (one: string, other: string): boolean =>
  hueGap(one, other) >= FAR_HUES || Math.abs(hslOf(one).l - hslOf(other).l) >= FAR_SHADES;

/** The best color that is clearly another one than those already taken. */
function nextOf(candidates: readonly Candidate[], taken: readonly string[]): string | null {
  const others = candidates
    .map(({ color }) => color)
    .filter((color) => taken.every((one) => isOther(one, color)));
  return others.find((color) => hslOf(color).l <= PALE) ?? others[0] ?? null;
}

function mainOf(colorful: readonly Candidate[]): string | undefined {
  const strongest = colorful.at(0);
  const first = colorful.find(({ isSecond }) => !isSecond);
  const isFar = first && strongest && strongest.score >= first.score * FAR_STRONGER;
  return (isFar ? strongest : (first ?? strongest))?.color;
}

type Brand = Pick<Colors, 'main' | 'second' | 'accent'>;

/** Main, second and accent. Without any color, a dark button is that of a black and white brand. */
function brandColors(colorful: readonly Candidate[], dark: string | null): Brand {
  const main = mainOf(colorful);
  if (!main) {
    return { main: dark, second: null, accent: null };
  }
  const named = colorful.filter(({ isSecond }) => isSecond);
  // Beside another color, that of a tool is left over, unless the website itself calls it second.
  const others = [...named, ...colorful.filter(({ color }) => !BOOTSTRAP.has(color))];
  const second = nextOf(others, [main]);
  const accent = second && nextOf(others, [main, second]);
  return { main, second, accent };
}

/** The few that stand out, those of the proposal first. A reader guesses; a person knows. */
function strongestOf(
  { main, second, accent }: Brand,
  offered: readonly Candidate[],
  dark: string | null,
): string[] {
  const all = [main, second, accent, dark, ...offered.map(({ color }) => color)];
  return all
    .filter((color) => color !== null)
    .reduce<string[]>(
      (kept, color) => (kept.every((one) => isOther(one, color)) ? [...kept, color] : kept),
      [],
    )
    .slice(0, MOST_STRONGEST);
}

/** Only the plain color of the page is proposed, so the words must read on that too. */
function reads(text: string, styles: Styles, page: string | null): boolean {
  const grounds = [page ?? '#FFFFFF', ...groundsOf(styles, PAGE)];
  return grounds.every((ground) => contrast(text, ground) >= READABLE);
}

/** The ground and the words. Words that would be hard to read on that ground are left out. */
function pageColors(styles: Styles): Pick<Colors, 'page' | 'card' | 'text'> {
  const page =
    paintOf(styles, PAGE, GROUND) ?? namedColor(styles, ['--background', '--bg', '--page']) ?? null;
  const card = namedColor(styles, ['--card', '--surface']) ?? paintOf(styles, CARD, GROUND) ?? null;
  const text =
    paintOf(styles, PAGE, ['color']) ?? namedColor(styles, ['--foreground', '--text']) ?? null;
  return { page, card, text: text && reads(text, styles, page) ? text : null };
}

export function colorsOf(styles: Styles): Pick<WebsiteBrand, 'colors' | 'strongest'> {
  // White, black and gray say nothing about a company, but for the button of one that has no more.
  const offered = candidatesOf(styles).filter(
    ({ color, score }) => score >= LEAST_OFFERED && isColorful(color),
  );
  const colorful = offered.filter(({ score }) => score >= LEAST_SCORE);
  const button = buttonColor(styles);
  const dark = button && !isColorful(button) && hslOf(button).l <= DARK ? button : null;
  const brand = brandColors(colorful, dark);
  return {
    colors: { ...brand, ...pageColors(styles) },
    strongest: strongestOf(brand, offered, dark),
  };
}
