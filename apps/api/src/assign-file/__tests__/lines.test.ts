import { describe, expect, it } from 'vitest';
import { ASSIGN_FILE_LIMITS } from '@open-lms/contracts';
import { ApiError } from '../../errors.js';
import { readFile } from '../lines.js';

const read = (text: string) => readFile(Buffer.from(text));
const problemOf = (text: string): string | undefined => {
  try {
    read(text);
    return undefined;
  } catch (err) {
    return err instanceof ApiError ? err.details?.[0]?.path : String(err);
  }
};

describe('reading a file of assignments', () => {
  it('finds the columns in any order and by the names people give them', () => {
    const { lines, ignoredColumns } = read(
      'Due Date;E-mail;Notes;Course title;Access_ends\n2027-01-14; a@example.test ;x;Fire, first aid;\n',
    );
    expect(ignoredColumns).toEqual(['Notes']);
    expect(lines).toEqual([
      {
        line: 2,
        extra: false,
        typed: { email: 'a@example.test', course: 'Fire, first aid', due: '2027-01-14', ends: '' },
      },
    ]);
  });

  it('counts the lines as a spreadsheet does, past empty ones and breaks in quotes', () => {
    const { lines } = read('email,course\n\na@example.test,"Fire\nsafety"\nb@example.test,Fire\n');
    expect(lines.map(({ line }) => line)).toEqual([3, 5]);
  });

  it('says when a line has more cells than the first one names', () => {
    const { lines } = read('email,course\na@example.test,Fire, first aid\n');
    expect(lines[0].extra).toBe(true);
  });

  it.each([
    ['', 'file.empty'],
    ['email,course\n', 'file.empty'],
    ['email,name\na@example.test,A\n', 'file.columns'],
    ['course\nFire\n', 'file.columns'],
    ['email,course,due,due date\na,b,,\n', 'file.columns'],
    ['email,course\n"a,b\n', 'file.quotes'],
    ['email,course\na\0,b\n', 'file.encoding'],
  ])('%j: %s', (text, problem) => {
    expect(problemOf(text)).toBe(problem);
  });

  it('takes as many lines as it says, and no more', () => {
    const file = (count: number) => `email,course\n${'a@example.test,Fire\n'.repeat(count)}`;
    expect(read(file(ASSIGN_FILE_LIMITS.lines)).lines).toHaveLength(ASSIGN_FILE_LIMITS.lines);
    expect(problemOf(file(ASSIGN_FILE_LIMITS.lines + 1))).toBe('file.lines');
  });
});
