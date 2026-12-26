import { describe, expect, it } from 'vitest';
import { hasTooManyValues, MAX_JSON_VALUES } from '../json-values.js';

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
