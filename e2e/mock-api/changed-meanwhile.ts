// The rule of the real API for a change that says what it was made from.
import type { Course } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';

const FIELDS = ['title', 'description', 'objectives', 'content'] as const;
type Seen = Partial<Record<(typeof FIELDS)[number], unknown>>;
export interface SeenBefore {
  was?: Seen;
}

/** An uploaded file is told by its missing address, and the order of the parts says nothing. */
function plain(value: unknown): string {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return JSON.stringify(value || null);
  }
  const parts = Object.entries(value as Record<string, unknown>).filter(
    ([name, part]) => name !== 'file' && part !== null,
  );
  return JSON.stringify(parts.sort(([one], [other]) => one.localeCompare(other)));
}

/** Refuses, by name, the fields that are neither what they were nor what is sent. */
export function changedMeanwhile(course: Course, { was, ...sent }: Seen & SeenBefore) {
  const clashes = FIELDS.filter(
    (field) =>
      sent[field] !== undefined &&
      was?.[field] !== undefined &&
      ![was[field], sent[field]].map(plain).includes(plain(course[field])),
  );
  const refused = clashes.map((path) => ({ path, message: 'changed meanwhile' }));
  return refused.length === 0 ? null : (failure('conflict', refused) satisfies Answer);
}
