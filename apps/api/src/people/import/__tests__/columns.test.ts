import { describe, expect, it } from 'vitest';
import { spreadsheetText } from '@open-lms/contracts';
import { givenNames, readTable, type Columns } from '../columns.js';

const columnsWith = (names: readonly string[]): Columns<string> => ({
  knownAs: new Map([['email', 'email']]),
  given: givenNames(names),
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

describe('two names that the LMS writes the same way', () => {
  const PAIRS = [
    ["'+A, +B", '+A, +B'],
    ["'+A", '+A'],
  ];
  const unclear = (column: number) =>
    expect.objectContaining({
      details: [expect.objectContaining({ path: 'file.columns', column })],
    });

  it.each(PAIRS)('finds %s when there is no field %s', (name) => {
    const found = { places: { email: 0, [name]: 1 }, ignored: [] };
    expect(read(['email', spreadsheetText(name)], [name])).toEqual(found);
    expect(read(['email', name], [name])).toEqual(found);
  });

  it.each(PAIRS)('refuses the heading of %s when %s is a field too', (name, other) => {
    const written = spreadsheetText(name);
    expect(written).toBe(spreadsheetText(other));
    for (const names of [
      [name, other],
      [other, name],
    ]) {
      expect(() => read(['email', written], names)).toThrow(unclear(2));
      expect(() => read(['', 'Phone', written, 'email'], names)).toThrow(unclear(3));
    }
  });

  it.each(PAIRS)('takes the other of %s and %s when it is typed as it is', (name, other) => {
    expect(read(['email', other], [name, other])).toEqual({
      ...{ places: { email: 0, [other]: 1 }, ignored: [] },
    });
  });

  it('does not refuse a file for what a separator that is not its own makes of it', () => {
    const columns = { ...columnsWith(["'+A", '+A']), needed: ['email', 'team'] as const };
    const knownAs = new Map([...columns.knownAs, ['team', 'team']]);
    // Read with commas, the second heading is one that both names can have.
    const { places, separator } = readTable("email;team;x,'+A,y\r\n", { ...columns, knownAs });
    expect({ separator, places: Object.fromEntries(places) }).toEqual({
      ...{ separator: ';', places: { email: 0, team: 1 } },
    });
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
