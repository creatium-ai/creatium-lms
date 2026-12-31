import type { SurveyOption } from '@open-lms/contracts';

/** The options of a choice as they are written, one on each line, and which saved one each line is. */
export interface WrittenOptions {
  options: string;
  /** A place for every line, empty ones too. Null for a line that is a new option. */
  optionIds: readonly (string | null)[];
}

interface Line {
  text: string;
  id: string | null;
}

export const writtenOf = (saved: readonly SurveyOption[]): WrittenOptions => ({
  options: saved.map(({ text }) => text).join('\n'),
  // No options is one empty line.
  optionIds: saved.length === 0 ? [null] : saved.map(({ id }) => id),
});

const linesOf = ({ options, optionIds }: WrittenOptions): Line[] =>
  options.split('\n').map((text, index) => ({ text: text.trim(), id: optionIds[index] ?? null }));

/** The options there are: every line with something on it. */
export const textsOf = (options: string): string[] =>
  options
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

/** How many lines at the start of both read the same. */
function sameAtStart(one: readonly string[], other: readonly string[]): number {
  const end = one.findIndex((text, index) => text !== other[index]);
  return end === -1 ? one.length : end;
}

/** Lines that read the same keep their id. The others take the ids that are left, in order. */
function matched(before: readonly Line[], texts: readonly string[]): (string | null)[] {
  const left = [...before];
  const kept = texts.map((text) => {
    const at = text === '' ? -1 : left.findIndex((line) => line.text === text);
    return at === -1 ? undefined : left.splice(at, 1)[0];
  });
  return kept.map((line) => (line ?? left.shift())?.id ?? null);
}

/**
 * The options after one change to the text. Followed from change to change, so that renaming one
 * and adding or removing another never gives an option the answers of its neighbor.
 */
export function rewritten(before: WrittenOptions, options: string): WrittenOptions {
  const lines = linesOf(before);
  const old = lines.map(({ text }) => text);
  const texts = options.split('\n').map((line) => line.trim());
  const start = sameAtStart(old, texts);
  const end = sameAtStart(old.slice(start).reverse(), texts.slice(start).reverse());
  const idsOf = (part: readonly Line[]) => part.map(({ id }) => id);
  return {
    options,
    optionIds: [
      ...idsOf(lines.slice(0, start)),
      ...matched(lines.slice(start, lines.length - end), texts.slice(start, texts.length - end)),
      ...idsOf(lines.slice(lines.length - end)),
    ],
  };
}

/**
 * What is saved. A line that reads like a saved option is that option, also when it was cut and put
 * back somewhere else. Any other keeps the id it was followed by.
 */
export function savedOptions(written: WrittenOptions, saved: readonly SurveyOption[] = []) {
  const lines = linesOf(written).filter(({ text }) => text !== '');
  const known = new Map(saved.map(({ id, text }) => [text, id]));
  const taken = new Set(lines.map(({ text }) => known.get(text)));
  return lines.map(({ text, id: followed }) => {
    const id = known.get(text) ?? (followed !== null && taken.has(followed) ? null : followed);
    return id === null ? { text } : { id, text };
  });
}
