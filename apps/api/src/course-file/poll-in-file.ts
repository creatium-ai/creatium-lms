import { MAX_POLL_OPTIONS, MIN_POLL_OPTIONS, PollInput } from '@open-lms/contracts';
import { type PollJson } from '@open-lms/db';
import { z } from 'zod';

/** What a poll asks, without a word of what anyone answered. Its answers get new ids. */
export const PollInFile = PollInput.extend({
  options: z
    .array(PollInput.shape.options.element.omit({ id: true }))
    .min(MIN_POLL_OPTIONS)
    .max(MAX_POLL_OPTIONS)
    .refine(
      (all) => new Set(all.map(({ text }) => text.toLowerCase())).size === all.length,
      'Two answers are the same',
    ),
});

export const pollInFile = ({ options, ...poll }: PollJson): z.infer<typeof PollInFile> => ({
  kind: 'poll',
  ...poll,
  options: options.map(({ text }) => ({ text })),
});
