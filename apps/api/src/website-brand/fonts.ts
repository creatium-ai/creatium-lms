import { OPEN_FONTS, type FoundFont, type OpenFont } from '@open-lms/contracts';
import { filled, isFor, type Rule } from './css.js';
import { type Styles } from './evidence.js';

const HEADING = /^h[1-3]$/i;
const PAGE = /^(body|html|:root|:host)$/i;

/** Names for "whatever the computer has", and for a kind of font. */
const GENERIC =
  /^(-apple-system|blinkmacsystemfont|system-ui|ui-[a-z-]+|sans-serif|serif|monospace|cursive|inherit|initial|unset|revert|emoji|segoe ui.*|apple color emoji|noto color emoji)$/i;
/** Pictures drawn as letters. */
const ICONS = /(icon|awesome|glyph|symbols|swiper|slick|emoji)/i;

/** Fonts that are no open font themselves, by how they look. The first group that fits counts. */
const LOOKS: readonly [RegExp, OpenFont][] = [
  [/(playfair|didot|bodoni|canela|display serif)/i, 'Playfair Display'],
  [
    /(georgia|garamond|times|caslon|baskerville|tiempos|serif 4|charter|palatino)/i,
    'Source Serif 4',
  ],
  [/(slab|rockwell|clarendon)/i, 'Merriweather'],
  [/(futura|gotham|avant|proxima|metropolis|figtree|montserrat)/i, 'Montserrat'],
  [/(circular|gilroy|product|sofia|geometric|euclid|poppins)/i, 'Poppins'],
  [/(round|nunito|quicksand)/i, 'Nunito'],
  [/(avenir|satoshi|plus jakarta|manrope|sora)/i, 'Manrope'],
  [/(frutiger|myriad|segoe|source sans)/i, 'Source Sans 3'],
];

const bare = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');
const OPEN = new Map<string, OpenFont>(OPEN_FONTS.map((font) => [bare(font), font]));
/** What tools add to a name: the file's kind, or a code of their own. */
const cleaned = (name: string): string =>
  name
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .replace(/^__(.{1,60})_[0-9a-f]{6}$/i, '$1')
    .replace(/_/g, ' ')
    .replace(/[\s-]*(fallback|variable|webfont|vf|var|regular|bold|medium)$/i, '');

/** The font that a list such as `"Brand Sans", Arial, sans-serif` asks for. */
function fontOf(list: string): FoundFont | null {
  const names = list
    .replace(/!important/i, '')
    .split(',')
    .map(cleaned);
  // A list that starts with the computer's own font names the others only for older computers.
  const first = names.find((name) => name !== '');
  if (first === undefined || GENERIC.test(first) || ICONS.test(first)) {
    return null;
  }
  const same = OPEN.get(bare(first));
  if (same) {
    return { font: same, isSame: true };
  }
  const like = LOOKS.find(([looks]) => looks.test(first))?.[1];
  const isSerif = names.includes('serif');
  return { font: like ?? (isSerif ? 'Source Serif 4' : 'Inter'), isSame: false };
}

/** `font: 400 1rem/1.5 "Brand Sans", serif`: the names come after the size. */
const NAMES_AFTER_SIZE = /^\D*(?:\d{3}\s+)?[\d.]+(?:[a-z]+|%)(?:\s*\/\s*[\d.]+[a-z%]*)?\s+(.+)$/i;

function listIn(rule: Rule, variables: Styles['variables']): string | undefined {
  const lists = rule.sets.map(([property, value]) => {
    if (property === 'font-family') {
      return filled(value, variables);
    }
    return property === 'font' ? NAMES_AFTER_SIZE.exec(filled(value, variables))?.[1] : undefined;
  });
  return lists.filter((list) => list !== undefined).at(-1);
}

function fontFor({ rules, variables }: Styles, selector: RegExp): FoundFont | null {
  return rules
    .filter((rule) => isFor(rule, selector))
    .map((rule) => fontOf(listIn(rule, variables) ?? ''))
    .reduce((last, font) => font ?? last, null);
}

/** Headings without a font of their own have that of the page. */
export function fontsOf(styles: Styles): {
  headingFont: FoundFont | null;
  bodyFont: FoundFont | null;
} {
  const bodyFont = fontFor(styles, PAGE);
  return { headingFont: fontFor(styles, HEADING) ?? bodyFont, bodyFont };
}
