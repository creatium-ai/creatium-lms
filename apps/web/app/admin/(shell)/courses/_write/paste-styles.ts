import { without } from './paste-cut';

/**
 * The looks that a pasted page gives by its `<style>` blocks, put on the parts they are about. The
 * page is a document of its own, which shows nothing, and only the looks named here are read: so
 * nothing in a block can load, move or cover anything.
 */
const READ = [
  ...['color', 'background-color', 'font-size', 'font-weight', 'font-style', 'display'],
  ...['text-decoration', 'text-decoration-line', 'text-align', 'vertical-align', 'visibility'],
  'margin-left',
] as const;

interface Rule {
  selector: string;
  looks: [name: string, value: string, isStrong: boolean][];
}

/** A page of a large site has thousands of rules. What is pasted from it needs few. */
const MOST_RULES = 3000;
const MOST_PARTS = 200_000;
const MARKS = /<!--|-->/g;
const LOADS = /url\s*\(|image-set|expression\s*\(|@import/i;

/** Where the block that opens here ends. */
function endOf(css: string, open: number): number {
  let depth = 0;
  for (let at = open; at < css.length; at += 1) {
    depth += css[at] === '{' ? 1 : 0;
    depth -= css[at] === '}' ? 1 : 0;
    if (depth === 0) {
      return at;
    }
  }
  return css.length;
}

/** The browser says what a block means, on a part that is nowhere. */
function looksOf(block: string, probe: HTMLElement): Rule['looks'] {
  const lines = block.split(';').filter((line) => !LOADS.test(line));
  probe.style.cssText = lines.join(';');
  return READ.flatMap((name): Rule['looks'] => {
    const value = probe.style.getPropertyValue(name);
    return value ? [[name, value, probe.style.getPropertyPriority(name) === 'important']] : [];
  });
}

/** What is only for a small screen or for print, as in `@media`, is left out. */
function rulesIn(source: string, probe: HTMLElement): Rule[] {
  const css = without(source, '/*', '*/').replace(MARKS, '');
  const rules: Rule[] = [];
  let at = 0;
  while (at < css.length && rules.length < MOST_RULES) {
    const open = css.indexOf('{', at);
    if (open < 0) {
      break;
    }
    const end = endOf(css, open);
    const head = css.slice(at, open).split(';').at(-1)?.trim() ?? '';
    const looks = head.startsWith('@') ? [] : looksOf(css.slice(open + 1, end), probe);
    if (looks.length > 0) {
      // Each name before the block is looked for by itself, so each one counts.
      const selectors = head.split(',').slice(0, MOST_RULES - rules.length);
      rules.push(...selectors.map((selector) => ({ selector, looks })));
    }
    at = end + 1;
  }
  return rules;
}

const count = (selector: string, part: RegExp): number => selector.match(part)?.length ?? 0;
/** An id counts for more than any class, and a class for more than any tag. */
const weightOf = (selector: string): number =>
  count(selector, /#[\w-]/g) * 10_000 +
  count(selector, /\.[\w-]|\[|:[a-z]/gi) * 100 +
  count(selector, /(?:^|[\s>+~])[a-z]/gi);

function partsAt(root: Document, selector: string): HTMLElement[] {
  try {
    return [...root.querySelectorAll<HTMLElement>(selector)];
  } catch {
    // Not one this browser knows.
    return [];
  }
}

const STRONG = 1_000_000;
type Won = Map<string, { value: string; weight: number }>;

function choose(won: Won, { looks }: Rule, weight: number): void {
  for (const [name, value, isStrong] of looks) {
    const own = weight + (isStrong ? STRONG : 0);
    if (own >= (won.get(name)?.weight ?? 0)) {
      won.set(name, { value, weight: own });
    }
  }
}

/** A part's own style wins, as it does in a browser. */
function wear(part: HTMLElement, won: Won): void {
  for (const [name, { value, weight }] of won) {
    if (weight >= STRONG || part.style.getPropertyValue(name) === '') {
      part.style.setProperty(name, value);
    }
  }
}

export function wearStyles(root: Document): void {
  const source = [...root.querySelectorAll('style')].map((style) => style.textContent).join('\n');
  const rules = source.trim() ? rulesIn(source, root.createElement('span')) : [];
  const worn = new Map<HTMLElement, Won>();
  let left = MOST_PARTS;
  for (const rule of rules) {
    if (left <= 0) {
      break;
    }
    const weight = weightOf(rule.selector);
    for (const part of partsAt(root, rule.selector).slice(0, left)) {
      const won: Won = worn.get(part) ?? new Map();
      worn.set(part, won);
      choose(won, rule, weight);
      left -= 1;
    }
  }
  worn.forEach((won, part) => wear(part, won));
}
