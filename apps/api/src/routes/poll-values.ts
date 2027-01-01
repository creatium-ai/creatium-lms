import { randomUUID } from 'node:crypto';
import { type PollContent, type PollInput } from '@open-lms/contracts';
import { type PollJson } from '@open-lms/db';

/** A poll as it is stored. A new answer gets its id here, and a kept one has the id it had. */
export const toPollValues = ({ kind, options, ...poll }: PollInput) => ({
  kind,
  contentUrl: null,
  completionRule: 'on_answer' as const,
  poll: {
    ...poll,
    options: options.map(({ id, text }) => ({ id: id ?? randomUUID(), text })),
  },
});

export const toPollContent = (poll: PollJson): PollContent => ({ kind: 'poll', ...poll });
