import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { questionsIn } from './enrolment-questions.js';

// A query that asks whether an enrolment still stands is a way into a course, or a read of who is
// in one. Each must also ask whether access has ended, or be named here with why it need not.

const SOURCE = fileURLToPath(new URL('..', import.meta.url));
const ASKS_THE_END = /stillOpen\(/g;

/** File, and how many of its questions need not ask about the end. */
const WITHOUT_THE_END: Record<string, [number, string]> = {
  'coach-memory.ts': [3, 'what a person finished stays theirs after the end, and opens no course'],
  'courses/assign-by-file.ts': [2, 'an admin enrolls, and keeps the end they have'],
  'courses/assign-file.ts': [2, 'a file of assignments says of each whether access has ended'],
  'courses/certificate-download.ts': [1, 'a certificate stays its owner’s after the end'],
  'courses/completion-mark.ts': [1, 'an admin marks somebody also after the end'],
  'courses/course-grades.ts': [
    1,
    'the gradebook keeps everyone, so it asks for scores of everyone',
  ],
  'courses/due.ts': [1, 'a late person stays late in the admin lists after the end'],
  'courses/enrol-by-hand.ts': [1, 'an admin changes a due date'],
  'courses/enrolment-list.ts': [1, 'a list takes back what a list gave, also after the end'],
  'courses/enrolments.ts': [4, 'an admin enrolls and removes'],
  'courses/given-by-list.ts': [1, 'notes who gave it for all who have it, also after the end'],
  'courses/groups/members.ts': [1, 'an admin puts people in a group, also after the end'],
  'courses/groups/people.ts': [1, 'an admin chooses among everyone in the course'],
  'courses/groups/together.ts': [
    1,
    'people without a group are counted among everyone in the course',
  ],
  'courses/items/lesson-mark.ts': [1, 'an admin marks a lesson also after the end'],
  'courses/items/total.ts': [1, 'only when somebody who lost the course finished it'],
  'courses/learner-status.ts': [1, 'reports keep everyone, as the counts do'],
  'courses/my-course.ts': [2, 'the lists still show the course, and say that access ended'],
  'courses/progress-counts.ts': [1, 'reports keep everyone'],
  'due-reminders/finished.ts': [1, 'who finished a course keeps that after the end'],
  'enrolment-rules/after-course.ts': [
    3,
    'who finished a course keeps that after the end, and who holds the next one has it already',
  ],
  'enrolment-rules/dry-run.ts': [
    4,
    'who a rule would add, as applying it does: who finished or is enrolled, also after the end',
  ],
  'lti/shared-scores.ts': [1, 'who finished is still told to the other LMS after the end'],
  'overview/learning.ts': [1, 'reports keep everyone'],
  'overview/units.ts': [1, 'reports keep everyone'],
  'people/summary.ts': [1, 'reports keep everyone'],
  'practice-history.ts': [1, 'counts what a person finished themself, and opens no course'],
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
  const without = questionsIn(text) - count(text, ASKS_THE_END);
  return without > (WITHOUT_THE_END[file]?.[0] ?? 0) ? [{ file, without }] : [];
});

describe('the end of a person’s access', () => {
  it('is asked wherever an enrolment is asked whether it stands', () => {
    expect(unasked).toEqual([]);
  });
});

describe('the look for an enrolment that stands', () => {
  it.each([
    ['its column', 'isNull(enrolments.removedAt)'],
    ['its column by the schema', 'isNull(schema.enrolments.removedAt)'],
    ['SQL with its short name', 'from enrolments e where e.removed_at is null'],
    ['SQL with another name', 'from enrolments held where held.removed_at is null'],
    ['SQL that says as', 'join enrolments as held on held.removed_at is null'],
    ['SQL with a table filled in', 'from ${enrolments} held where held.removed_at is null'],
    ['an alias', "const held = alias(enrolments, 'held'); isNull(held.removedAt);"],
    ['a table in a variable', 'const table = schema.enrolments; isNull(table.removedAt);'],
    ['SQL with no name before the column', 'from enrolments where removed_at is null'],
    [
      'such a column after another condition',
      'from ${enrolments} where user_id = ${id} and removed_at is null',
    ],
    ['such a column in a change', 'update enrolments set due_at = null where removed_at is null'],
    [
      'the relational way',
      'db.query.enrolments.findMany({ where: (row, { isNull }) => isNull(row.removedAt) });',
    ],
  ])('sees %s', (_what, source) => {
    expect(questionsIn(source)).toBe(1);
  });

  it.each([
    ['another table with such a column', 'from course_items i where i.removed_at is null'],
    ['a name from no enrolment', 'isNull(courseItems.removedAt)'],
    ['a column in a variable', 'const id = enrolments.id; isNull(id.removedAt);'],
    ['a word of SQL after the table', 'delete from enrolments where removed_at < now()'],
    ['such a column of another table', 'from course_items where removed_at is null'],
    [
      'one further on in the file',
      'from enrolments e`; sql`from course_items where removed_at is null',
    ],
  ])('leaves alone %s', (_what, source) => {
    expect(questionsIn(source)).toBe(0);
  });
});
