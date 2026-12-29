import { describe, expect, it } from 'vitest';
import { calendarText, folded, textValue, type DayEntry } from '../ics.js';
import { readIcs } from './read-ics.js';

const AT = new Date('2026-12-26T08:09:10.123Z');
const URL = 'https://learn.example.test/courses/1';
const entry = (given: Partial<DayEntry> = {}): DayEntry => ({
  uid: 'one@due-dates',
  day: '2027-01-12',
  title: 'Fire safety',
  ...given,
});
const fileOf = (...entries: DayEntry[]): string =>
  calendarText({ name: 'Course due dates', entries, at: AT });
const titleRead = (title: string): string => readIcs(fileOf(entry({ title }))).entries[0].title;

describe('an .ics file', () => {
  it('has each entry as a whole day', () => {
    const { about, entries } = readIcs(fileOf(entry({ url: URL, description: `Open: ${URL}` })));
    expect(about['X-WR-CALNAME']).toBe('Course due dates');
    expect(entries).toEqual([
      {
        uid: 'one@due-dates',
        start: '20270112',
        end: '20270113',
        title: 'Fire safety',
        description: `Open: ${URL}`,
        url: URL,
        names: ['UID', 'DTSTAMP', 'DTSTART', 'DTEND', 'SUMMARY', 'DESCRIPTION', 'URL', 'TRANSP'],
      },
    ]);
  });

  it.each([
    ['2026-12-31', '20270101'],
    ['2028-02-28', '20280229'],
    ['2027-02-28', '20270301'],
  ])('ends the day after %s on %s', (day, end) => {
    expect(readIcs(fileOf(entry({ day }))).entries[0].end).toBe(end);
  });

  it('is whole without entries, so an app takes it as empty and not as broken', () => {
    expect(readIcs(fileOf()).entries).toEqual([]);
  });

  it('says when it was made, in UTC and to the second', () => {
    expect(fileOf(entry())).toContain('\r\nDTSTAMP:20261226T080910Z\r\n');
  });
});

describe('a title', () => {
  it.each([
    ['commas, semicolons; and \\ backslashes', undefined],
    ['a colon: and "quotes"', undefined],
    ['two\nlines', undefined],
    ['two\r\nlines', 'two\nlines'],
    ['old\rMac', 'old\nMac'],
    ['a\u2028b\u2029c\u0085d', 'a\nb\nc\nd'],
    ['a\u0000b\u0007c\u001bd\u007fe\u000bf', 'abcdef'],
    ['ends in a backslash\\', undefined],
    ['\\n is not a line break', undefined],
    ['', undefined],
  ])('%j is read back as it was meant', (title, meant = title) => {
    expect(titleRead(title)).toBe(meant);
  });

  it.each([
    'Done\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:x\r\nSUMMARY:Injected',
    'Done\nATTENDEE:mailto:someone@example.test',
    'Done\r\n ;VALUE=DATE:20200101',
    'Done\u2028BEGIN:VALARM',
  ])('%j can add neither an entry nor a property', (title) => {
    const { entries } = readIcs(fileOf(entry({ title }), entry({ uid: 'two@due-dates' })));
    expect(entries.map(({ uid }) => uid)).toEqual(['one@due-dates', 'two@due-dates']);
    expect(entries[0].names).toEqual(entries[1].names);
  });

  it.each([
    ['emoji', '\u{1f469}\u{1f3fd}\u200d\u{1f680}'.repeat(40)],
    [
      'Arabic',
      '\u0627\u0644\u0633\u0644\u0627\u0645\u0629 \u0645\u0646 \u0627\u0644\u062d\u0631\u064a\u0642 '.repeat(
        20,
      ),
    ],
    ['Japanese', '\u706b\u707d\u5b89\u5168\u7814\u4fee'.repeat(30)],
    ['escapes only', ',;\\\n'.repeat(60)],
  ])('of much %s is folded at 75 octets and never inside a character', (_what, title) => {
    expect(titleRead(title)).toBe(title);
  });
});

it('folds no line that fits, and the first that does not', () => {
  expect(folded('x'.repeat(75))).toBe('x'.repeat(75));
  expect(folded('x'.repeat(76))).toBe(`${'x'.repeat(75)}\r\n x`);
  expect(
    folded('x'.repeat(75 + 74 + 1))
      .split('\r\n')
      .map((line) => line.length),
  ).toEqual([75, 75, 2]);
});

it('escapes no colon, as the standard has it', () => {
  expect(textValue('Due: 5,5; \\ x\n')).toBe('Due: 5\\,5\\; \\\\ x\\n');
});
