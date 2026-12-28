import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Company, type Files, filesOf, openCompany } from './every-file/company.js';
import { NAME_PLACES } from './every-file/name-places.js';
import { type NameKind, NAMES } from './every-file/names.js';
import { cellsOf, formulasIn } from './every-file/spreadsheet.js';

/*
 * Every file that the API writes, with names that a file or a spreadsheet can trip over. What
 * comes out is what went in, and a spreadsheet runs nothing of it.
 */

let c: Company;
const files = new Map<NameKind, Files>();

beforeAll(async () => {
  c = await openCompany();
  for (const [kind] of NAMES) {
    files.set(kind, await filesOf(c, kind));
  }
}, 240_000);
afterAll(() => c.close());

describe.each(Object.entries(NAME_PLACES))('%s', (_, { says, kept }) => {
  it.each(NAMES)('is what was typed: %s', async (kind, typed) => {
    expect(await says(files.get(kind) as Files)).toBe(kept(typed));
  });
});

describe.each(['learners', 'everyCourse', 'logOfPerson', 'logOfCourse'] as const)(
  'the CSV file "%s"',
  (which) => {
    it.each(NAMES)('has nothing that a spreadsheet runs: %s', (kind) => {
      expect(formulasIn((files.get(kind) as Files)[which])).toEqual([]);
    });

    it.each(NAMES)('has as many cells in each line as in the first: %s', (kind) => {
      const lines = cellsOf((files.get(kind) as Files)[which]);
      expect(lines.length).toBeGreaterThan(1);
      expect(new Set(lines.map((cells) => cells.length)).size).toBe(1);
    });
  },
);
