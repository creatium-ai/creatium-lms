import { type OwnFieldRow } from './types.js';

export type Value = string | number;
/** What a person has in a field, by the id of the field. Null: nothing. */
export interface OwnValueGiven {
  id: string;
  value: Value | null;
}
export interface OwnValueRow extends OwnValueGiven {
  value: Value;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (value: Value | null): value is string =>
  typeof value === 'string' && UUID.test(value);

/** Eleven digits before the point and four after it: what the column holds without rounding. */
const TOO_LARGE = 1e11;
const isStorable = (value: number): boolean =>
  Math.abs(value) < TOO_LARGE && Number(value.toFixed(4)) === value;

/** A day that exists, from the year 1000 to 9999. */
function isDay(value: string): boolean {
  const at = /^[1-9]\d{3}-\d\d-\d\d$/.test(value) ? new Date(`${value}T00:00:00Z`) : undefined;
  return at !== undefined && !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value);
}

/** Whether a field of this kind can hold it. Whether a choice is in the list is asked apart. */
export function fitsKind(kind: OwnFieldRow['kind'], value: Value): boolean {
  switch (kind) {
    case 'text':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && isStorable(value);
    case 'date':
      return typeof value === 'string' && isDay(value);
    case 'choice':
      return isUuid(value);
  }
}
