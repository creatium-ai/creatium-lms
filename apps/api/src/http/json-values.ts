/**
 * How many values one JSON text may have, all lists and objects in it counted together. The largest
 * real request, a megabyte of members for one group, stays below this.
 */
export const MAX_JSON_VALUES = 50_000;

const valuesIn = (value: unknown): readonly unknown[] =>
  typeof value === 'object' && value !== null ? Object.values(value) : [];

/** Asked before the shape is checked. It does not recurse, so any depth is fine. */
export function hasTooManyValues(json: unknown): boolean {
  const open = [json];
  let count = 0;
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    const values = valuesIn(next);
    count += values.length;
    if (count > MAX_JSON_VALUES) {
      return true;
    }
    for (const value of values) {
      if (typeof value === 'object' && value !== null) {
        open.push(value);
      }
    }
  }
  return false;
}
