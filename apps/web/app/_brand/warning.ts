import { makerTokens } from '@open-lms/maker-ui';

const { gold } = makerTokens;

/**
 * What asks for attention, such as "Overdue", "Failed" or a button that deletes. Always our own
 * gold: in a company's color it would look like "Done". The learner pages have theirs in
 * `shell.module.css`, as `--warning`.
 */
export const WARNING = {
  words: gold['700'],
  /** Words of more weight, and what buttons are filled with. */
  strong: gold['800'],
  /** A bar without words. */
  shape: gold['400'],
} as const;
