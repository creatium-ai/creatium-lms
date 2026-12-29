import { wholeCharacters } from '@open-lms/contracts';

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

/** A value and where it was found: its name in what holds it. */
interface Place {
  value: unknown;
  name?: string | number;
  within?: Place;
}

function pathTo(place: Place): (string | number)[] {
  const path: (string | number)[] = [];
  for (let at: Place | undefined = place; at?.name !== undefined; at = at.within) {
    path.push(at.name);
  }
  return path.reverse();
}

function placesIn(within: Place): Place[] {
  const { value } = within;
  return Array.isArray(value)
    ? value.map((one: unknown, name) => ({ value: one, name, within }))
    : Object.entries(value ?? {}).map(([name, one]) => ({ value: one, name, within }));
}

/**
 * Where half a character is, in a text or in the name of a value: then it is where what has that
 * name is. Asked after `hasTooManyValues`, so it never looks at more than those.
 */
export function halfCharacterAt(json: unknown): (string | number)[] | undefined {
  const open: Place[] = [{ value: json }];
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    const { value } = next;
    if (typeof value === 'string' && !wholeCharacters(value)) {
      return pathTo(next);
    }
    if (typeof value === 'object') {
      const places = placesIn(next);
      if (places.some(({ name }) => typeof name === 'string' && !wholeCharacters(name))) {
        return pathTo(next);
      }
      open.push(...places);
    }
  }
  return undefined;
}
