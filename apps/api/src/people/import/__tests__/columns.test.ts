import { describe, expect, it } from 'vitest';
import { spreadsheetText } from '@open-lms/contracts';
import { sameText } from '@open-lms/db';
import { readTable, type Columns } from '../columns.js';

const columnsWith = (names: readonly string[]): Columns<string> => ({
  knownAs: new Map([['email', 'email']]),
  given: new Map(names.map((name) => [sameText(name), name])),
  needed: ['email'],
});
/** What becomes of the headings of a file, in a company with fields of these names. */
function read(headings: readonly string[], names: readonly string[]) {
  const first = headings.map((heading) => `"${heading}"`).join(',');
  const { places, ignored } = readTable(`${first}\r\n`, columnsWith(names));
  return { places: Object.fromEntries(places), ignored };
}

describe('the name of an own field that could run as a formula', () => {
  it.each(['=Allowance', '+Allowance', '-Allowance', '＠Allowance', '@Allowance', 'Pay, +extra'])(
    'is found when the LMS wrote %s into a file, and as it is',
    (name) => {
      const written = spreadsheetText(name);
      expect(written).not.toBe(name);
      const found = { places: { email: 0, [name]: 1 }, ignored: [] };
      expect(read(['email', written], [name])).toEqual(found);
      expect(read(['email', written.toUpperCase()], [name])).toEqual(found);
      expect(read(['email', name], [name])).toEqual(found);
    },
  );

  it('is there twice when a file has it both ways', () => {
    const twice = { path: 'file.columns', message: 'The first line names the +A column twice' };
    expect(() => read(['email', '+A', "'+A"], ['+A'])).toThrow(
      expect.objectContaining({ details: [twice] }),
    );
  });
});

describe('an apostrophe in a heading', () => {
  it.each(["'Abd's desk", "Driver's license", "'+A"])('stays in the name %s', (name) => {
    expect(read(['email', name], [name])).toEqual({
      ...{ places: { email: 0, [name]: 1 }, ignored: [] },
    });
  });

  it('is part of a name: without it, it is another one', () => {
    expect(read(['email', "'Desk"], ['Desk'])).toEqual({
      places: { email: 0 },
      ignored: ["'Desk"],
    });
  });

  it('is shown as the file has it when no field has the name', () => {
    expect(read(['email', "'+Phone"], ['+A']).ignored).toEqual(["'+Phone"]);
  });

  it('makes no heading of the LMS out of another one', () => {
    expect(read(["'=email", 'email'], [])).toEqual({ places: { email: 1 }, ignored: ["'=email"] });
  });
});
