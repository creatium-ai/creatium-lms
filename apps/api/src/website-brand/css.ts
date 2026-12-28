import { LONGEST, Variables } from './variables.js';

export interface Rule {
  selector: string;
  /** Property and value, in order. Names are in lower case. */
  sets: [string, string][];
}

/** What is read of a style sheet, and how many rules and settings are kept of it. */
export interface Wanted {
  isWanted: (name: string) => boolean;
  most: number;
}

/** A page has a few thousand rules. Far more is no style sheet of a website. */
export const MOST_RULES = 60_000;
const LONGEST_NAME = 100;
const DEEPEST = 20;
/** A style for paper, for another color scheme or for a moment in between is not how a page looks. */
const NOT_NOW = /@media[^{]*\b(print|prefers-color-scheme:\s*dark)|@(-[a-z]+-)?keyframes/i;

function endOf(css: string, mark: string, from: number): number {
  const end = css.indexOf(mark, from);
  return end < 0 ? css.length : end + mark.length;
}

function endOfString(css: string, at: number): number {
  let end = at + 1;
  while (end < css.length && css[end] !== css[at]) {
    end += css[end] === '\\' ? 2 : 1;
  }
  return end + 1;
}

/** Where a comment, a string or an address that starts at `at` ends. `at` itself for others. */
function skip(css: string, at: number): number {
  if (css.startsWith('/*', at)) {
    return endOf(css, '*/', at + 2);
  }
  if (css[at] === '"' || css[at] === "'") {
    return endOfString(css, at);
  }
  // An address in quotes is a string like any other.
  const isBare = css.startsWith('url(', at) && !/["']/.test(css[at + 4] ?? '');
  return isBare ? endOf(css, ')', at + 4) : at;
}

function setOf(text: string): [string, string] | undefined {
  const colon = text.indexOf(':');
  const name = text.slice(0, colon).trim().toLowerCase();
  return colon > 0 && name.length <= LONGEST_NAME && /^[\w-]+$/.test(name)
    ? [
        name,
        text
          .slice(colon + 1)
          .trim()
          .slice(0, LONGEST),
      ]
    : undefined;
}

interface Block extends Rule {
  isIgnored: boolean;
}

/** Takes the text piece by piece, split at `{`, `;` and `}`. */
class Rules {
  readonly closed: Rule[] = [];
  private readonly open: Block[] = [];
  private kept = 0;

  constructor(private readonly wanted: Wanted) {}

  get isFull(): boolean {
    return this.kept >= this.wanted.most || this.open.length >= DEEPEST;
  }

  private keep(block: Block | undefined, set: [string, string] | undefined): void {
    if (block && set && !block.isIgnored && this.wanted.isWanted(set[0])) {
      this.kept += 1;
      block.sets.push(set);
    }
  }

  mark(mark: string, text: string): void {
    const block = this.open.at(-1);
    if (mark === '{') {
      const selector = text.trim().slice(0, LONGEST);
      const isIgnored = block?.isIgnored === true || NOT_NOW.test(selector);
      this.open.push({ selector, sets: [], isIgnored });
      return;
    }
    this.keep(block, setOf(text));
    if (mark === '}') {
      this.open.pop();
      if (block && !block.isIgnored && block.sets.length > 0) {
        this.closed.push({ selector: block.selector, sets: block.sets });
      }
    }
  }
}

const ALL: Wanted = { isWanted: () => true, most: MOST_RULES };

/** One pass over the text, whatever is in it. A block inside `@media` counts like any other. */
export function rulesOf(css: string, wanted: Wanted = ALL): Rule[] {
  const rules = new Rules(wanted);
  let text = '';
  let at = 0;
  while (at < css.length && !rules.isFull) {
    const end = skip(css, at);
    if (end > at) {
      text += css.startsWith('/*', at) ? ' ' : css.slice(at, end);
      at = end;
      continue;
    }
    const mark = css[at];
    if (mark === '{' || mark === ';' || mark === '}') {
      rules.mark(mark, text);
      text = '';
    } else {
      text += mark;
    }
    at += 1;
  }
  return rules.closed;
}

/** Commas in functions, quoted strings and attributes belong to the selector. */
export function selectorsOf({ selector }: Rule): string[] {
  if (!selector.includes(',')) {
    return [selector];
  }
  const parts: string[] = [];
  let start = 0;
  let depth = 0;
  for (let at = 0; at < selector.length; at++) {
    const char = selector[at];
    if (char === '\\') {
      at++;
    } else if (char === '"' || char === "'") {
      at = endOfString(selector, at) - 1;
    } else if ('(['.includes(char)) {
      depth++;
    } else if (')]'.includes(char)) {
      depth--;
    } else if (char === ',' && depth === 0) {
      parts.push(selector.slice(start, at).trim());
      start = at + 1;
    }
  }
  parts.push(selector.slice(start).trim());
  return parts;
}

/** Whether one of the selectors of a rule is like this. */
export const isFor = (rule: Rule, one: RegExp): boolean =>
  selectorsOf(rule).some((part) => one.test(part));

const ROOT = /^(:root|html|body|:host)$/i;

/** The variables of a page. What the page as a whole says goes over what a part of it says. */
export function variablesOf(rules: readonly Rule[]): Variables {
  const ofParts = new Map<string, string>();
  const ofPage = new Map<string, string>();
  for (const rule of rules) {
    const into = isFor(rule, ROOT) ? ofPage : ofParts;
    for (const [name, value] of rule.sets) {
      if (name.startsWith('--') && (into === ofPage || !ofParts.has(name))) {
        into.set(name, value);
      }
    }
  }
  return new Variables(new Map([...ofParts, ...ofPage]));
}
