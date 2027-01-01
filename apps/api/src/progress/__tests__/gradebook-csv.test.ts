import { describe, expect, it } from 'vitest';
import { gradebookCsv } from '../gradebook-csv.js';

function header(titles: string[], enabled = true): string {
  const lessons = titles.map((title, i) => ({ id: String(i), title, weight: 1 }));
  return gradebookCsv({ enabled, lessons, people: [] }).trim();
}

describe('gradebook CSV column names', () => {
  it.each([
    { titles: ['Quiz', 'Quiz (2)', 'Quiz'], expected: '"Quiz","Quiz (2)","Quiz (3)"' },
    { titles: ['Quiz', 'Quiz', 'Quiz (2)'], expected: '"Quiz","Quiz (3)","Quiz (2)"' },
    { titles: ['Quiz (2)', 'Quiz', 'Quiz'], expected: '"Quiz (2)","Quiz","Quiz (3)"' },
    { titles: ['Quiz', 'Quiz', 'Quiz'], expected: '"Quiz","Quiz (2)","Quiz (3)"' },
  ])('keeps literal titles in their columns for $titles', ({ titles, expected }) => {
    expect(header(titles)).toBe(`"Name",${expected},"Course grade"`);
  });

  it('reserves only the report columns actually present', () => {
    expect(header(['Name', 'Course grade'])).toBe(
      '"Name","Name (2)","Course grade (2)","Course grade"',
    );
    expect(header(['Name', 'Course grade'], false)).toBe('"Name","Name (2)","Course grade"');
  });

  it('compares the labels a spreadsheet receives after formula escaping', () => {
    expect(header(['=Quiz', "'=Quiz", '=Quiz (2)'])).toBe(
      `"Name","'=Quiz","'=Quiz (3)","'=Quiz (2)","Course grade"`,
    );
  });
});
