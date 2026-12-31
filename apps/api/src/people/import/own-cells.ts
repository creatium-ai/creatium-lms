import { OWN_VALUE_LIMITS, OwnValueChanges, type ImportReason } from '@open-lms/contracts';
import { fitsKind, sameText, type OwnFieldRow, type OwnValueRow, type Value } from '@open-lms/db';
import { dayPlaceIn, readDay } from '../../assign-file/days.js';
import { type ImportLine } from './lines.js';

/** Why a cell of an own field cannot be used, and in which field. */
export interface OwnFault {
  reason: ImportReason;
  reasonField: string;
}
/** What a line gives in the own fields, or the first thing in them that cannot be used. */
export type OwnCells = { values: OwnValueRow[] } | OwnFault;

type Read = { is: Value } | ImportReason;

// What a request that changes one person may hold.
const GivenValue = OwnValueChanges.element.shape.value;
const { before, after } = OWN_VALUE_LIMITS.digits;
// With a point only: 1,234 is another number in another country.
const NUMBER = new RegExp(`^[+-]?0*\\d{1,${before}}(\\.\\d{1,${after}}0*)?$`);
/** Every year of four digits: a first day at work can be long ago. */
const YEARS = { first: 1000, last: 9999 };

/** Why a value is refused that the field cannot hold, so that it says how to write it. */
const UNFIT: Readonly<Record<OwnFieldRow['kind'], ImportReason>> = {
  text: 'own_invalid',
  number: 'own_not_number',
  date: 'own_not_day',
  choice: 'own_invalid',
};

/** How the cells of a column are read. `column` holds all of them, for what only they tell. */
function readerOf({ kind, options }: OwnFieldRow, column: () => string[]): (cell: string) => Read {
  switch (kind) {
    case 'text':
      return (cell) => ({ is: cell });
    case 'number':
      return (cell) => (NUMBER.test(cell) ? { is: Number(cell) } : 'own_not_number');
    case 'date': {
      const place = dayPlaceIn(column(), YEARS);
      return (cell) => {
        const read = readDay(cell, place, YEARS);
        if (typeof read === 'object') {
          return { is: read.day };
        }
        return read === 'unclear' ? 'own_unclear_date' : 'own_not_day';
      };
    }
    case 'choice': {
      const ids = new Map(options.map(({ id, name }) => [sameText(name), id]));
      return (cell) => {
        const is = ids.get(sameText(cell));
        return is === undefined ? 'own_unknown_choice' : { is };
      };
    }
  }
}

/** Reads the cells of a column, as a request that changes one person is read. */
function columnReader(field: OwnFieldRow, column: () => string[]) {
  const read = readerOf(field, column);
  return (cell: string): { is: Value | null } | ImportReason => {
    const found = read(cell);
    if (typeof found === 'string') {
      return found;
    }
    const given = GivenValue.safeParse(found.is);
    const fits = given.success && (given.data === null || fitsKind(field.kind, given.data));
    return fits ? { is: given.data } : UNFIT[field.kind];
  };
}

/** Reads the own fields of each line. An empty cell gives nothing, as in every other column. */
export function ownCellsReader(
  lines: readonly ImportLine[],
  fields: readonly OwnFieldRow[],
): (line: ImportLine) => OwnCells {
  const readers = fields.map((field, at) => ({
    field,
    read: columnReader(field, () => lines.map(({ own }) => own[at])),
  }));
  return ({ own }) => {
    const values: OwnValueRow[] = [];
    for (const [at, { field, read }] of readers.entries()) {
      const found = own[at] === '' ? { is: null } : read(own[at]);
      if (typeof found === 'string') {
        return { reason: found, reasonField: field.name };
      }
      if (found.is !== null) {
        values.push({ id: field.id, value: found.is });
      }
    }
    return { values };
  };
}
