import { textOfCell } from '@open-lms/contracts';
import { sameText } from '@open-lms/db';
import { fileFault } from './fault.js';
import { recordsOf, type FileRecord } from './records.js';

/** The columns a file may have, and by which headings each is known. */
export interface Columns<Name extends string> {
  /** Written in small letters, with one space where a heading has spaces, `_` or `-`. */
  knownAs: ReadonlyMap<string, Name>;
  /** Headings that stand for a column only in a file where no other heading names it. */
  otherwise?: ReadonlyMap<string, Name>;
  /** Names somebody gave, as `sameText` writes them: `_` and `-` are part of such a name. */
  given?: ReadonlyMap<string, Name>;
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
  separator: string;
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

/** A given name as it is written, or as the LMS writes it into a file: `+A` is `'+A` there. */
const givenAt = <Name>(given: ReadonlyMap<string, Name>, heading: string): Name | undefined =>
  given.get(sameText(heading)) ?? given.get(sameText(textOfCell(heading)));

/** The column each heading names, if it names one. */
function namesOf<Name extends string>(
  headings: readonly string[],
  { knownAs, otherwise, given }: Columns<Name>,
): (Name | undefined)[] {
  const names = headings.map(
    (heading) => knownAs.get(plain(heading)) ?? (given && givenAt(given, heading)),
  );
  const named = new Set(names);
  return headings.map((heading, at) => {
    const other = otherwise?.get(plain(heading));
    return names[at] ?? (named.has(other) ? undefined : other);
  });
}

function placesOf<Name extends string>(names: readonly (Name | undefined)[]): Map<Name, number> {
  const places = new Map<Name, number>();
  names.forEach((name, at) => {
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
export function readTable<Name extends string>(whole: string, columns: Columns<Name>): Table<Name> {
  const { needed } = columns;
  const told = SEPARATOR_LINE.exec(whole);
  const text = told ? whole.slice(told[0].length) : whole;
  if (text.trim() === '') {
    throw fileFault('file.empty', 'The file is empty');
  }
  const separator = (told ? [told[1]] : SEPARATORS).find((one) => {
    const named = new Set(namesOf(firstOf(text, one), columns));
    return needed.every((name) => named.has(name));
  });
  if (separator === undefined) {
    throw noColumns(needed);
  }
  const records = recordsOf(text, separator);
  const { cells: headings } = records.next().value as FileRecord;
  const names = namesOf(headings, columns);
  return {
    separator,
    places: placesOf(names),
    width: widthOf(headings),
    ignored: headings
      .filter((heading, at) => heading.trim() !== '' && names[at] === undefined)
      .map((heading) => heading.trim().slice(0, SHOWN.length))
      .slice(0, SHOWN.headings),
    records,
  };
}
