import { z } from 'zod';

/** Asks a list for how many rows all its pages hold. Counting costs, so it is not done unasked. */
export const AskTotal = z
  .literal('true')
  .transform(() => true)
  .optional();

/**
 * The rows on all pages together, counted with the list's own filters and permissions. Missing
 * when it was not asked for, when an older API answers, and when counting took too long.
 */
export const ListTotal = z.number().int().nonnegative().optional();
