import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// A query that asks whether an enrolment still stands is a way into a course, or a read of who is
// in one. Each must also ask whether access has ended, or be named here with why it need not.

const SOURCE = fileURLToPath(new URL('..', import.meta.url));
const STANDS = /enrolments\.removedAt|enrolments(\.|\}\.)removed_at|\be\.removed_at/g;
const ASKS_THE_END = /stillOpen\(/g;

/** File, and how many of its questions need not ask about the end. */
const WITHOUT_THE_END: Record<string, [number, string]> = {
  'courses/completion-mark.ts': [1, 'an admin marks somebody also after the end'],
  'courses/due.ts': [1, 'a late person stays late in the admin lists after the end'],
  'courses/enrol-by-hand.ts': [1, 'an admin changes a due date'],
  'courses/enrolments.ts': [4, 'an admin enrolls and removes'],
  'courses/items/total.ts': [1, 'only when somebody who lost the course finished it'],
  'courses/learner-status.ts': [1, 'reports keep everyone, as the counts do'],
  'courses/my-course.ts': [2, 'the lists still show the course, and say that access ended'],
  'courses/progress-counts.ts': [1, 'reports keep everyone'],
  'enrolment-rules/after-course.ts': [2, 'who finished a course keeps that after the end'],
  'enrolment-rules/dry-run.ts': [1, 'who a rule would add'],
  'overview/learning.ts': [1, 'reports keep everyone'],
  'overview/units.ts': [1, 'reports keep everyone'],
  'people/summary.ts': [1, 'reports keep everyone'],
};

const sources = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      return entry.name === '__tests__' || entry.name === 'schema' ? [] : sources(path);
    }
    return entry.name.endsWith('.ts') ? [path] : [];
  });

const count = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0;

const unasked = sources(SOURCE).flatMap((path) => {
  const text = readFileSync(path, 'utf8');
  const file = relative(SOURCE, path).replaceAll('\\', '/');
  const without = count(text, STANDS) - count(text, ASKS_THE_END);
  return without > (WITHOUT_THE_END[file]?.[0] ?? 0) ? [{ file, without }] : [];
});

describe('the end of a person’s access', () => {
  it('is asked wherever an enrolment is asked whether it stands', () => {
    expect(unasked).toEqual([]);
  });
});
