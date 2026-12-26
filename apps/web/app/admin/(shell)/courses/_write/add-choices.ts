import { WRITE_COPY as C } from './write-copy';

/** What the menu can put on the page, in its order. */
export const ADD_NAMES = [
  'picture',
  'video',
  'embed',
  'note',
  'table',
  'fold',
  'button',
  'quote',
  'line',
  'math',
  'footnote',
  'contents',
] as const;
export type AddName = (typeof ADD_NAMES)[number];

/** The ones whose name has a word that starts with what was typed. */
export const choicesFor = (typed: string): AddName[] =>
  ADD_NAMES.filter((name) =>
    C[name]
      .toLowerCase()
      .split(/[\s-]/)
      .some((word) => word.startsWith(typed.toLowerCase())),
  );

const COLUMNS = 4;
const STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -COLUMNS,
  ArrowDown: COLUMNS,
};

/** Where an arrow key leads among `count` choices, or null for another key. */
export function stepTo(key: string, at: number, count: number): number | null {
  const step = STEPS[key];
  if (step === undefined) {
    return null;
  }
  const next = at + step;
  if (Math.abs(step) === 1) {
    return (next + count) % count;
  }
  return next >= 0 && next < count ? next : at;
}
