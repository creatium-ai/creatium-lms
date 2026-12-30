import { expect, it } from 'vitest';
import { type OwnFieldRow } from '@open-lms/db';
import { readFile } from '../lines.js';
import { ownCellsReader } from '../own-cells.js';

const NORTH = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const fieldOf = (kind: OwnFieldRow['kind']): OwnFieldRow => ({
  ...{ id: crypto.randomUUID(), about: 'person', name: 'Cost center', kind },
  ...{ isUnique: false, managersSee: false, revision: 0 },
  options: kind === 'choice' ? [{ id: NORTH, name: 'North Side' }] : [],
});

/** What each cell of one column is read as: its value, null for none, or why it is refused. */
function read(kind: OwnFieldRow['kind'], ...cells: string[]) {
  const lines = cells.map((cell, at) => `p${at}@example.test,"${cell.replaceAll('"', '""')}"`);
  const text = ['email,COST  center', ...lines].join('\n');
  const file = readFile(Buffer.from(text), [fieldOf(kind)]);
  const cellsOf = ownCellsReader(file.lines, file.ownFields);
  return file.lines.map((line) => {
    const own = cellsOf(line);
    return 'reason' in own ? own.reason : (own.values[0]?.value ?? null);
  });
}

it('reads a text in the spelling in which it is stored', () => {
  expect(read('text', ' 00123 ', 'two  words', 'Zoe\u0301', '', ' \u00a0 ')).toEqual([
    ...['00123', 'two words', 'Zo\u00e9', null, null],
  ]);
  expect(read('text', "'=1+1", "'-5", "O'Neil")).toEqual(['=1+1', '-5', "O'Neil"]);
});

it.each(['x'.repeat(201), 'a\u0007b', 'a\u200bb', '\u2800'])(
  'refuses a text that a person cannot be given on a page: %j',
  (cell) => expect(read('text', cell)).toEqual(['own_invalid']),
);

it('reads a number with a point, and refuses one that would be another when stored', () => {
  expect(
    read('number', '12', '-5', "'-5", '+7', '0012.50', '99999999999.1234', '1.500000'),
  ).toEqual([12, -5, -5, 7, 12.5, 99999999999.1234, 1.5]);
  const refused = [
    '1,234',
    '3,5',
    '1.23456',
    '100000000000',
    '1e3',
    '12 %',
    'NaN',
    '.5',
    '5.',
    '0x10',
  ];
  expect(read('number', ...refused)).toEqual(refused.map(() => 'own_not_number'));
});

it('reads a day of any year as a file of assignments does', () => {
  expect(read('date', '1998-03-01', '1 Mar 1998', '01.03.1998', '3/1/1998', '3/14/1998')).toEqual([
    ...['1998-03-01', '1998-03-01', '1998-03-01', '1998-03-01', '1998-03-14'],
  ]);
  expect(read('date', '3/1/1998')).toEqual(['own_unclear_date']);
  expect(read('date', '1998-02-30', '31.02.2026', '0998-01-01', '35855')).toEqual(
    Array.from({ length: 4 }, () => 'own_not_day'),
  );
});

it('finds a choice by its name, whatever the letter case, and never makes one', () => {
  expect(read('choice', 'north  side', 'NORTH SIDE', '', 'South', NORTH)).toEqual([
    ...[NORTH, NORTH, null, 'own_unknown_choice', 'own_unknown_choice'],
  ]);
});
