import type { ImportRow } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { toCsv } from '../app/admin/(shell)/analytics/export/csv';
import { csvText, hasMarks, leftOutRows } from '../app/admin/(shell)/people/_import/csv-file';

/*
 * The files the web app writes hold names that people typed, and lines of a file from anywhere. A
 * spreadsheet that opens one must not take any of it for a formula.
 */

/** The cells a program reads that takes `separator` for the comma, as RFC 4180 has it. */
function cellsOf(file: string, separator: string): string[] {
  const text = file.replace(/^\ufeff/, '');
  const cell = new RegExp(
    `(?:"((?:[^"]|"")*)")?([^${separator}\\r\\n]*)(${separator}|\\r?\\n|\\r|$)`,
    'y',
  );
  const cells: string[] = [];
  while (cell.lastIndex < text.length) {
    const [, quoted = '', rest] = cell.exec(text) as RegExpExecArray;
    cells.push(quoted.replaceAll('""', '"') + rest);
  }
  return cells;
}

const RUNS = /^\s*[=+\-@\uff1d\uff0b\uff0d\uff20]/;
const formulasIn = (file: string): string[] =>
  [',', ';', '\t'].flatMap((separator) => cellsOf(file, separator)).filter((c) => RUNS.test(c));

const lineWith = (displayName: string): ImportRow => ({
  line: 2,
  email: 'anna at example',
  displayName,
  team: '',
  role: '',
  outcome: 'refused',
  reason: 'invalid_email',
});

/** Every way the web app writes a name into a file. */
const FILES: Record<string, (name: string) => string> = {
  'the numbers of Analytics': (name) => toCsv([['Counted', name, 3, null]]),
  'the lines an import left out': (name) => csvText(leftOutRows({ rows: [lineWith(name)] })),
  'the own fields of a line left out': (cell) =>
    csvText(leftOutRows({ rows: [{ ...lineWith(''), ownFields: [cell] }], ownColumns: [cell] })),
  'a list of names': (name) => csvText([['name'], [name]]),
};

const FORMULAS = {
  'at the start': '=1+1',
  'after a plus': '+1',
  'after a minus': '-1',
  'after an at': '@SUM(A1)',
  'after spaces': '  =1+1',
  'in the wide form some keyboards type': '\uff1d1+1',
  'after a semicolon': 'Sales;=1+1;',
  'after a comma': 'Sales, =1+1',
  'after a tab': 'Sales\t=1+1',
  'after a line break': 'Sales\n=1+1',
  'after a quote': 'Sales";"=1+1',
};

describe.each(Object.entries(FILES))('%s', (_, fileWith) => {
  it.each(Object.entries(FORMULAS))('runs no formula %s', (_where, name) => {
    expect(formulasIn(fileWith(name))).toEqual([]);
  });

  it.each(['Sales & support - EMEA', 'a=b', 'maria+test@example.test', 'North > South'])(
    'leaves %j as it is',
    (name) => {
      expect(cellsOf(fileWith(name), ',')).toContain(name);
    },
  );
});

describe('the page of an import', () => {
  it.each(Object.entries(FORMULAS))('says that a line has marks, with a formula %s', (_, name) => {
    expect(hasMarks({ rows: [lineWith(name)] })).toBe(true);
  });
});
