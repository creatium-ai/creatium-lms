import { describe, expect, it } from 'vitest';
import { halfCharacterAt, hasTooManyValues, MAX_JSON_VALUES } from '../json-values.js';

const zeros = (count: number): number[] => new Array<number>(count).fill(0);
const nested = (depth: number): unknown => {
  let value: unknown = [];
  for (let level = 0; level < depth; level += 1) {
    value = [value];
  }
  return value;
};

describe('how many values a JSON text may have', () => {
  it.each([
    ['a list', zeros(MAX_JSON_VALUES)],
    ['an object', Object.fromEntries(zeros(MAX_JSON_VALUES).entries())],
    ['lists in lists', [zeros(MAX_JSON_VALUES / 2 - 1), zeros(MAX_JSON_VALUES / 2 - 1)]],
  ])('is as many as the limit in %s, and not one more', (_, full) => {
    expect(hasTooManyValues(full)).toBe(false);
    const more = Array.isArray(full) ? [...full, 0] : { ...full, more: 0 };
    expect(hasTooManyValues(more)).toBe(true);
  });

  it.each([undefined, null, 'text', 1, {}])('is never passed by %j', (json) => {
    expect(hasTooManyValues(json)).toBe(false);
  });

  it('has room for a megabyte of group members', () => {
    const member = { value: 'a'.repeat(36), type: 'User' };
    const members = zeros(Math.floor(1024 ** 2 / `${JSON.stringify(member)},`.length));
    expect(hasTooManyValues({ members: members.map(() => member) })).toBe(false);
  });

  it('counts at any depth', () => {
    expect(hasTooManyValues(nested(MAX_JSON_VALUES))).toBe(false);
    expect(hasTooManyValues(nested(MAX_JSON_VALUES + 1))).toBe(true);
  });
});

describe('where a JSON text has half a character', () => {
  const HALF = 'bad \ud800 end';

  it.each<[string, unknown, (string | number)[]]>([
    ['the text itself', HALF, []],
    ['a field', { title: HALF }, ['title']],
    [
      'a list in an object',
      { modules: [{ title: 'a' }, { title: HALF }] },
      ['modules', 1, 'title'],
    ],
    ['a name, said by what holds it', { custom: { [HALF]: HALF } }, ['custom']],
  ])('is found in %s', (_, json, at) => {
    expect(halfCharacterAt(json)).toEqual(at);
  });

  it.each([undefined, null, 1, true, 'Ropes 🧗', { 'Ropes 🧗': ['🧗', null] }])(
    'is nowhere in %j',
    (json) => {
      expect(halfCharacterAt(json)).toBeUndefined();
    },
  );

  // One copy of the way there for each step of it would take all memory.
  it('is found at any depth', () => {
    let deep: unknown = HALF;
    for (let level = 0; level < MAX_JSON_VALUES; level += 1) {
      deep = { a: deep };
    }
    expect(halfCharacterAt(deep)).toHaveLength(MAX_JSON_VALUES);
  });
});
