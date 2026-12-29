/** Which of the two numbers in 3/4/2027 is the day, when the file tells. */
export type DayPlace = 'first' | 'second' | undefined;

/** A day as "2027-01-14". `unclear`: it can be two days, and the file does not say which. */
export type ReadDay = { day: string } | 'bad' | 'unclear';

const YEAR_FIRST = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/;
const DAY_FIRST = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;
const EITHER_WAY = /^(\d{1,2})([-/])(\d{1,2})\2(\d{4})$/;
const DAY_AND_NAME = /^(\d{1,2})[\s-]+([a-z]{3,9})\.?,?[\s-]+(\d{4})$/i;
const NAME_AND_DAY = /^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/i;
const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const SHORTEST_NAME = 3;
/** The years a due date can be in, as `DueInstant` of the contracts has them. */
const YEARS = { first: 2000, last: 2999 };

/** 0 for a word that is no month. "Sept" is one of the ways people write it. */
const monthNamed = (word: string): number =>
  word.length < SHORTEST_NAME
    ? 0
    : MONTHS.findIndex((name) => name.startsWith(word.toLowerCase())) + 1;

/** Undefined for a day no calendar has, such as February 30. */
function dayOf(year: number, month: number, day: number): string | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  const isReal = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isReal && year >= YEARS.first && year <= YEARS.last
    ? date.toISOString().slice(0, 'YYYY-MM-DD'.length)
    : undefined;
}

const found = (day: string | undefined): ReadDay => (day === undefined ? 'bad' : { day });

interface Both {
  dayFirst: string | undefined;
  daySecond: string | undefined;
}

/** 3/4/2027 read in both ways. Undefined for a cell that is written in another way. */
function bothWays(typed: string): Both | undefined {
  const [, one, , two, year] = EITHER_WAY.exec(typed) ?? [];
  return year === undefined
    ? undefined
    : {
        dayFirst: dayOf(Number(year), Number(two), Number(one)),
        daySecond: dayOf(Number(year), Number(one), Number(two)),
      };
}

/**
 * Where the day stands in the dates with slashes. One that can only be read in one way settles it
 * for the whole file. Undefined when none does, or when they say different things.
 */
export function dayPlaceIn(cells: readonly string[]): DayPlace {
  const told = new Set<DayPlace>();
  for (const cell of cells) {
    const both = bothWays(cell);
    if (both && (both.dayFirst === undefined) !== (both.daySecond === undefined)) {
      told.add(both.dayFirst === undefined ? 'second' : 'first');
    }
  }
  const [place] = told;
  return told.size === 1 ? place : undefined;
}

function chosen({ dayFirst, daySecond }: Both, place: DayPlace): ReadDay {
  if (dayFirst === undefined || daySecond === undefined || dayFirst === daySecond) {
    return found(dayFirst ?? daySecond);
  }
  return place === undefined ? 'unclear' : { day: place === 'first' ? dayFirst : daySecond };
}

/** Reads one cell. A year in two numbers and a time are refused: nothing is guessed. */
export function readDay(typed: string, place: DayPlace): ReadDay {
  const both = bothWays(typed);
  if (both) {
    return chosen(both, place);
  }
  const [, y, m, d] = YEAR_FIRST.exec(typed) ?? [];
  if (d !== undefined) {
    return found(dayOf(Number(y), Number(m), Number(d)));
  }
  const [, dotDay, dotMonth, dotYear] = DAY_FIRST.exec(typed) ?? [];
  if (dotYear !== undefined) {
    return found(dayOf(Number(dotYear), Number(dotMonth), Number(dotDay)));
  }
  const [, day, name, year] = DAY_AND_NAME.exec(typed) ?? [];
  if (year !== undefined) {
    return found(dayOf(Number(year), monthNamed(name), Number(day)));
  }
  const [, word, number, after] = NAME_AND_DAY.exec(typed) ?? [];
  return after === undefined
    ? 'bad'
    : found(dayOf(Number(after), monthNamed(word), Number(number)));
}
