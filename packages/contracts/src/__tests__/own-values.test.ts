import { describe, expect, it } from 'vitest';
import { OWN_VALUE_LIMITS, OwnValueChanges } from '../own-values.js';
import { PersonChangesBody } from '../people.js';

const ID = '5f0c8a52-7c1e-4e0b-9f1d-3a2b4c5d6e7f';
const taken = (value: unknown) => OwnValueChanges.safeParse([{ id: ID, value }]).success;
const read = (value: unknown) => OwnValueChanges.parse([{ id: ID, value }])[0].value;

describe('a value of a field of the company’s own', () => {
  it('is one line of text in one spelling, a number, or nothing', () => {
    expect(read('  00123 \n A ')).toBe('00123 A');
    expect(read(12.5)).toBe(12.5);
    expect(read(null)).toBe(null);
    expect(read('  ')).toBe(null);
  });

  it('keeps the joiners words and emoji are written with', () => {
    expect(read('علی\u200Cرضا')).toBe('علی\u200Cرضا');
    expect(read('👩\u200D🚀')).toBe('👩\u200D🚀');
  });

  it.each([
    ['a text that is too long', 'x'.repeat(OWN_VALUE_LIMITS.text + 1)],
    ['a control character', 'a\u0000b'],
    ['a character nobody sees', 'a\u200Bb'],
    ['half a character', 'a\uD83D'],
    ['an empty braille cell alone', '\u2800'],
    ['a filler and a joiner alone', '\u3164 \u200D'],
    ['yes or no', true],
    ['a list', ['a']],
    ['no value at all', undefined],
  ])('is refused as %s', (_what, value) => {
    expect(taken('x'.repeat(OWN_VALUE_LIMITS.text))).toBe(true);
    expect(taken(value)).toBe(false);
  });

  it('is given once for each field', () => {
    const twice = [
      { id: ID, value: 'a' },
      { id: ID.toUpperCase(), value: 'b' },
    ];
    expect(OwnValueChanges.safeParse(twice).success).toBe(false);
    expect(OwnValueChanges.safeParse([]).success).toBe(false);
  });
});

it('can be the only change of a person, with what was seen', () => {
  const ownFields = [{ id: ID, value: '7' }];
  expect(PersonChangesBody.parse({ ownFields, was: { ownFields } })).toEqual({
    ownFields,
    was: { ownFields },
  });
  expect(PersonChangesBody.safeParse({ was: { ownFields } }).success).toBe(false);
});
