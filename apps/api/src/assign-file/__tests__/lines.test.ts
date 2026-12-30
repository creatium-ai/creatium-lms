import { describe, expect, it } from 'vitest';
import { ASSIGN_FILE_LIMITS, spreadsheetText } from '@open-lms/contracts';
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
        fromCourse: ['Fire, first aid', ''],
      },
    ]);
  });

  it.each([
    ['email,user name,course', 'a@example.test,E-1042,Fire', 'user name'],
    ['User Name,E-mail,course', 'E-1042,a@example.test,Fire', 'User Name'],
    ['email,course id,course', 'a@example.test,HR-7,Fire', 'course id'],
  ])('takes the plain name of a column when there is another one: %s', (head, line, unused) => {
    const { lines, ignoredColumns } = read(`${head}\n${line}\n`);
    expect(lines[0].typed).toMatchObject({ email: 'a@example.test', course: 'Fire' });
    expect(ignoredColumns).toEqual([unused]);
  });

  it.each(['user name,course', 'username,course id'])(
    'takes the other when it is alone: %s',
    (head) => {
      const { lines, ignoredColumns } = read(`${head}\nE-1042,Fire\n`);
      expect(lines[0].typed).toMatchObject({ email: 'E-1042', course: 'Fire' });
      expect(ignoredColumns).toEqual([]);
    },
  );

  it('reads a very wide first line in a moment', () => {
    const wide = 'user name,'.repeat(200_000);
    const started = performance.now();
    const { lines } = read(`${wide}course,email\n${','.repeat(200_000)}Fire,a@example.test\n`);
    expect(performance.now() - started).toBeLessThan(4_000);
    expect(lines[0].typed).toMatchObject({ email: 'a@example.test', course: 'Fire' });
  });

  it('counts the lines as a spreadsheet does, past empty ones and breaks in quotes', () => {
    const { lines } = read('email,course\n\na@example.test,"Fire\nsafety"\nb@example.test,Fire\n');
    expect(lines.map(({ line }) => line)).toEqual([3, 5]);
  });

  it('knows each column by the name the API has for it', () => {
    const { lines, ignoredColumns } = read(
      'email,course,due,ends\na@example.test,Fire,2027-01-14,2027-02-01\n',
    );
    expect(lines[0].typed).toEqual({
      ...{ email: 'a@example.test', course: 'Fire', due: '2027-01-14', ends: '2027-02-01' },
    });
    expect(ignoredColumns).toEqual([]);
  });

  it('takes a course in quotes as it is, without the cells after it', () => {
    const { lines } = read(
      'email,course,notes\na@example.test,"Fire","part 2"\na@example.test,Fire,part 2\n',
    );
    expect(lines.map(({ typed, fromCourse }) => [typed.course, fromCourse])).toEqual([
      ['Fire', []],
      ['Fire', ['Fire', 'part 2']],
    ]);
  });

  it('takes the marks against formulas off a file of the LMS, and no other apostrophe', () => {
    const cell = spreadsheetText('=Fire');
    const { lines } = read(`email,course\na@example.test,${cell}\na@example.test,'90s music\n`);
    expect(cell).toBe("'=Fire");
    expect(lines.map(({ typed, fromCourse }) => [typed.course, fromCourse])).toEqual([
      ['=Fire', ['=Fire']],
      ["'90s music", ["'90s music"]],
    ]);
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
    ['email,e-mail,course\na,a,b\n', 'file.columns'],
    ['user name,username,course\na,a,b\n', 'file.columns'],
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
