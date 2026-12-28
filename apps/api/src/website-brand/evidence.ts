import { colorOf } from './color.js';
import { isFor, selectorsOf, type Rule } from './css.js';
import { type Variables } from './variables.js';

/** Everything a website says about its looks, before anything is chosen. */
export interface Styles {
  rules: readonly Rule[];
  variables: Variables;
  themeColor?: string;
}

/** What says that a color is the company's: how much each kind counts, and at most in all. */
const KINDS = {
  brandName: { each: 9, most: 9 },
  themeColor: { each: 5, most: 5 },
  mainName: { each: 6, most: 6 },
  secondName: { each: 3, most: 3 },
  button: { each: 1.5, most: 6 },
  bar: { each: 1, most: 3 },
  link: { each: 1, most: 2 },
  other: { each: 0.05, most: 3 },
} as const;
type Kind = keyof typeof KINDS;

export interface Candidate {
  color: string;
  score: number;
  /** Named second or accent, so it is not the main one. */
  isSecond: boolean;
}

/** Names that come with a tool, not with a company. */
const TOOLS =
  /^--(wp--preset|bs-|tw-|swiper|fa-|ot-|cc-|toastify|plyr|mdc|mat-|chakra|ant-|rs-|el-|v-)/;
/** What stands on a color, a state of it or a tint of it is not that color. */
const BESIDE =
  /[-_](text|foreground|fg|contrast|content|ink|on|hover|active|focus|disabled|light|lighter|lightest|dark|darker|darkest|soft|muted|subtle|tint|border|shadow|ring)$/;
/** The two ends of a scale are for words and grounds. The company's own color is in the middle. */
const RAMP_END = /-(0|25|50|100|200|300|800|900|950|1000)$/;
/** How something went, or a window about cookies: colored, but not the company's color. */
const ASIDE =
  /(success|error|danger|warning|invalid|alert|onetrust|cookie|consent|focus|disabled|recaptcha|swiper)/i;

const STATE = /(?:^|[-_:])(hover|active|focus|pressed|visited)(?:[-_:]|\b)/i;
const onlyStates = (rule: Rule) => selectorsOf(rule).every((part) => STATE.test(part));
const BUTTON = /(^button\b|\bbtn|button|[._-]cta\b)/i;
const BAR = /(^header\b|^nav\b|^footer\b|navbar|site-header|site-footer|masthead)/i;
const LINK = /^a(:link)?$/i;

export const PAINTS: ReadonlySet<string> = new Set([
  'background',
  'background-color',
  'color',
  'border-color',
  'fill',
]);
const GROUNDS = new Set(['background', 'background-color']);

function nameKind(name: string): Kind | undefined {
  if (
    STATE.test(name) ||
    TOOLS.test(name) ||
    ASIDE.test(name) ||
    BESIDE.test(name) ||
    RAMP_END.test(name)
  ) {
    return undefined;
  }
  if (/(^|[-_])brand([-_]|$)/.test(name)) {
    return /(second|accent|tertiary)/.test(name) ? 'secondName' : 'brandName';
  }
  if (/(^|[-_])(secondary|accent|highlight)([-_]|$)/.test(name)) {
    return 'secondName';
  }
  return /(^|[-_])(primary|main)([-_]|$)/.test(name) ? 'mainName' : undefined;
}

function paintKind(rule: Rule, property: string): Kind {
  if (GROUNDS.has(property)) {
    if (isFor(rule, BUTTON)) {
      return 'button';
    }
    return isFor(rule, BAR) ? 'bar' : 'other';
  }
  return property === 'color' && isFor(rule, LINK) ? 'link' : 'other';
}

/** A large website has a few hundred. */
const MOST_COLORS = 2000;

class Tally {
  private readonly counted = new Map<string, Partial<Record<Kind, number>>>();

  add(value: string | undefined, kind: Kind): void {
    const color = value && colorOf(value);
    if (color && (this.counted.has(color) || this.counted.size < MOST_COLORS)) {
      const counts = this.counted.get(color) ?? {};
      counts[kind] = (counts[kind] ?? 0) + 1;
      this.counted.set(color, counts);
    }
  }

  all(): Candidate[] {
    return [...this.counted].map(([color, counts]) => {
      const kinds = Object.entries(counts) as [Kind, number][];
      const score = kinds.reduce(
        (sum, [kind, count]) => sum + Math.min(count * KINDS[kind].each, KINDS[kind].most),
        0,
      );
      return { color, score, isSecond: 'secondName' in counts && !('brandName' in counts) };
    });
  }
}

/** Every color the website gives a meaning or paints with, the strongest first. */
export function candidatesOf({ rules, variables, themeColor }: Styles): Candidate[] {
  const tally = new Tally();
  tally.add(themeColor, 'themeColor');
  for (const [name, value] of variables.said) {
    const kind = nameKind(name.replace(/[-_]rgb$/, ''));
    if (kind) {
      tally.add(variables.filled(value), kind);
    }
  }
  for (const rule of rules) {
    if (selectorsOf(rule).every((part) => ASIDE.test(part)) || onlyStates(rule)) {
      continue;
    }
    for (const [property, value] of rule.sets) {
      if (PAINTS.has(property)) {
        tally.add(variables.filled(value), paintKind(rule, property));
      }
    }
  }
  return tally.all().sort((one, other) => other.score - one.score);
}

/** The last solid color of a property in the rules for these selectors: the last one wins. */
export function paintOf(
  { rules, variables }: Styles,
  selector: RegExp,
  properties: readonly string[],
): string | undefined {
  let found: string | undefined;
  for (const rule of rules) {
    if (!onlyStates(rule) && isFor(rule, selector)) {
      for (const [property, value] of rule.sets) {
        found = (properties.includes(property) && colorOf(variables.filled(value))) || found;
      }
    }
  }
  return found;
}

const COLORS_IN = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|(?:ok)?l(?:ab|ch)|color)\([^()]{1,100}\)/gi;

/** Every solid color behind the words of a page: of a gradient, all that it goes through. */
export function groundsOf({ rules, variables }: Styles, selector: RegExp): string[] {
  let found: string[] = [];
  for (const rule of rules) {
    if (isFor(rule, selector)) {
      for (const [property, value] of rule.sets) {
        const said = GROUNDS.has(property) ? variables.filled(value) : '';
        const colors = [...said.matchAll(COLORS_IN)].map(([color]) => colorOf(color));
        const solid = colors.filter((color) => color !== undefined);
        found = solid.length > 0 ? solid : found;
      }
    }
  }
  return found;
}

/** A color by the name of a variable, the first of these names that has one. */
export function namedColor({ variables }: Styles, names: readonly string[]): string | undefined {
  return names
    .map((name) => colorOf(variables.filled(variables.said.get(name) ?? '')))
    .find((color) => color !== undefined);
}

/** The color of the buttons, whichever it is. */
export const buttonColor = (styles: Styles): string | undefined =>
  paintOf(styles, BUTTON, [...GROUNDS]);
