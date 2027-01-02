import { isReservedOwnFieldName, type ImportRow } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { REASONS } from '../../_copy/import';
import { csvText, hasMarks, leftOutRows } from '../csv-file';

const ROW: ImportRow = {
  line: 7,
  email: 'anna at example',
  displayName: 'Kowalski, Anna',
  team: 'Sales',
  role: 'Learner',
  outcome: 'refused',
  reason: 'invalid_email',
};

describe('a CSV file to save', () => {
  it('starts with the mark that tells Excel it is UTF-8', () => {
    expect(csvText([['name']])).toBe('\uFEFFname\r\n');
  });

  it('puts quotes around a cell that needs them, and doubles those inside', () => {
    expect(csvText([['Kowalski, Anna', 'the "boss"', 'two\nlines', 'plain']])).toBe(
      '\uFEFF"Kowalski, Anna","the ""boss""","two\nlines",plain\r\n',
    );
  });

  it.each(['=1+1', '+1', '-1', '@sum'])('never writes %s as a formula', (cell) => {
    expect(csvText([[cell]])).toBe(`\uFEFF'${cell}\r\n`);
  });

  it('gives each left-out line with its number and reason, and what it said', () => {
    const added: ImportRow = { ...ROW, outcome: 'new', reason: undefined };
    expect(leftOutRows({ rows: [ROW, added] })).toEqual([
      ['left out line', 'left out reason', 'name', 'email', 'team', 'role'],
      ['7', REASONS.invalid_email, 'Kowalski, Anna', 'anna at example', 'Sales', 'Learner'],
    ]);
  });

  it('keeps what a line says in own fields, and names the field it was left out for', () => {
    const row: ImportRow = {
      ...{ ...ROW, reason: 'own_unknown_choice', reasonField: 'Site' },
      ownFields: ['Nowhere', '-5'],
    };
    const [headings, line] = leftOutRows({ rows: [row], ownColumns: ['Site', 'Reason'] });
    expect(headings?.slice(6)).toEqual(['Site', 'Reason']);
    expect(line?.slice(6)).toEqual(['Nowhere', '-5']);
    expect(line?.[1]).toBe(`Site: ${REASONS.own_unknown_choice}`);
  });

  it('keeps the direct manager and the start date of a line under names the import reads', () => {
    const row: ImportRow = { ...ROW, directManager: 'mona@example.org', startDate: '2026-12-28' };
    const [headings, line] = leftOutRows({ rows: [row, ROW] });
    expect(headings?.slice(6)).toEqual(['direct manager email', 'employment start date']);
    expect(line?.slice(6)).toEqual(['mona@example.org', '2026-12-28']);
  });

  it('marks the name of an own field that could run as a formula, like any other cell', () => {
    const file = csvText(leftOutRows({ rows: [], ownColumns: ['+Allowance', '＠Desk'] }));
    expect(file).toContain(",role,'+Allowance,'＠Desk\r\n");
  });

  it('gives its first columns names that no field of a company can have', () => {
    const [headings] = leftOutRows({ rows: [] });
    expect(headings?.every((name) => isReservedOwnFieldName('person', name))).toBe(true);
  });

  it('knows whether a line gets a mark', () => {
    expect(hasMarks({ rows: [ROW] })).toBe(false);
    expect(hasMarks({ rows: [ROW, { ...ROW, displayName: '-Anna' }] })).toBe(true);
  });
});
