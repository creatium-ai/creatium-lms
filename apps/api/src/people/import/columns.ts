import { fileFault } from './fault.js';
import { recordsOf, type FileRecord } from './records.js';

/** The columns a file may have, and by which headings each is known. */
export interface Columns<Name extends string> {
  /** Written in small letters, with one space where a heading has spaces, `_` or `-`. */
  knownAs: ReadonlyMap<string, Name>;
  /** Without these the first line is not taken for the one that names the columns. */
  needed: readonly [Name, ...Name[]];
}

const plain = (heading: string): string =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');

const SEPARATORS = [',', ';', '\t'];
/** Excel reads this first line as the separator to use, and leaves it out. */
const SEPARATOR_LINE = /^sep=([,;\t])(?:\r\n|\r|\n)/i;
const SHOWN = { headings: 20, length: 100 };

export interface Table<Name extends string> {
  /** Where each column is, and how many cells the first line names. */
  places: ReadonlyMap<Name, number>;
  width: number;
  ignored: string[];
  /** What the file holds, after the line that names the columns. */
  records: Generator<FileRecord>;
}

const firstOf = (text: string, separator: string): string[] => {
  try {
    const { value } = recordsOf(text, separator).next() as { value?: FileRecord };
    return value?.cells ?? [];
  } catch {
    // Read with a separator that is not the file's, its quotes need not make sense.
    return [];
  }
};

type NameOf<Name> = (heading: string) => Name | undefined;

function placesOf<Name extends string>(
  headings: readonly string[],
  nameOf: NameOf<Name>,
): Map<Name, number> {
  const places = new Map<Name, number>();
  headings.forEach((heading, at) => {
    const name = nameOf(heading);
    if (name && places.has(name)) {
      throw fileFault('file.columns', `The first line names the ${name} column twice`);
    }
    if (name) {
      places.set(name, at);
    }
  });
  return places;
}

// Excel can leave empty cells after the last heading.
const widthOf = (headings: readonly string[]): number =>
  headings.reduce((width, heading, at) => (heading.trim() === '' ? width : at + 1), 0);

function noColumns([first, ...more]: readonly [string, ...string[]]) {
  const which =
    more.length === 0
      ? `one of them has to be "${first}"`
      : `these have to be there: ${[first, ...more].join(', ')}`;
  return fileFault('file.columns', `The first line has to name the columns, and ${which}`);
}

/** Finds the separator and the columns, which may be in any order, from the file's first line. */
export function readTable<Name extends string>(
  whole: string,
  { knownAs, needed }: Columns<Name>,
): Table<Name> {
  const nameOf: NameOf<Name> = (heading) => knownAs.get(plain(heading));
  const told = SEPARATOR_LINE.exec(whole);
  const text = told ? whole.slice(told[0].length) : whole;
  if (text.trim() === '') {
    throw fileFault('file.empty', 'The file is empty');
  }
  const separator = (told ? [told[1]] : SEPARATORS).find((one) => {
    const named = new Set(firstOf(text, one).map(nameOf));
    return needed.every((name) => named.has(name));
  });
  if (separator === undefined) {
    throw noColumns(needed);
  }
  const records = recordsOf(text, separator);
  const { cells: headings } = records.next().value as FileRecord;
  return {
    places: placesOf(headings, nameOf),
    width: widthOf(headings),
    ignored: headings
      .map((heading) => heading.trim().slice(0, SHOWN.length))
      .filter((heading) => heading !== '' && nameOf(heading) === undefined)
      .slice(0, SHOWN.headings),
    records,
  };
}
