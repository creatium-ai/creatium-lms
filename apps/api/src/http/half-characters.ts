import { NO_HALF_CHARACTER, wholeCharacters } from '@open-lms/contracts';
import { ApiError } from '../errors.js';

/** Enough to put a body right: one that has more was cut or encoded wrongly as a whole. */
const MOST_NAMED = 5;
const LONGEST_PATH = 200;
const PLAIN_NAME = /^[\w-]{1,64}$/;

interface Place {
  path: string;
  value: unknown;
  /** Set below a name that is odd to read in an answer: the path stays that of the object above. */
  stays?: true;
}

function placeOf({ path, stays }: Place, name: string, value: unknown): Place {
  return stays || path.length > LONGEST_PATH || !PLAIN_NAME.test(name)
    ? { path, value, stays: true }
    : { path: `${path}.${name}`, value };
}

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;

const placesIn = (place: Place): Place[] =>
  isObject(place.value)
    ? Object.entries(place.value).map(([name, value]) => placeOf(place, name, value))
    : [];

/** Whether a text is cut, or one of the names in an object. What is in the object is not looked at. */
function isCut(value: unknown): boolean {
  if (typeof value === 'string') {
    return !wholeCharacters(value);
  }
  return isObject(value) && !Array.isArray(value) && !Object.keys(value).every(wholeCharacters);
}

// Asked of every body first, without the paths: they take ten times as long to put together.
export function hasHalfCharacters(body: unknown): boolean {
  const open = [body];
  while (open.length > 0) {
    const value = open.pop();
    if (isCut(value)) {
      return true;
    }
    if (isObject(value)) {
      for (const inside of Object.values(value)) {
        open.push(inside);
      }
    }
  }
  return false;
}

/**
 * Where in a JSON body half a character is, in a text or in the name of a field: the first few
 * places, each once. It does not recurse, so any depth is fine.
 */
export function halfCharactersIn(body: unknown): string[] {
  const open: Place[] = [{ path: 'body', value: body }];
  const found = new Set<string>();
  for (let next = open.pop(); next && found.size < MOST_NAMED; next = open.pop()) {
    if (isCut(next.value)) {
      found.add(next.path);
    }
    for (const place of placesIn(next).reverse()) {
      open.push(place);
    }
  }
  return [...found];
}

/** Says where, and never what: a password or a token may be in the body. */
export function refuseHalfCharacters(body: unknown): void {
  if (hasHalfCharacters(body)) {
    const details = halfCharactersIn(body).map((path) => ({ path, message: NO_HALF_CHARACTER }));
    throw new ApiError('validation_failed', 'Some of the input is not valid', details);
  }
}
