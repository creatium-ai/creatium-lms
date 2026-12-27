import { describe, expect, it } from 'vitest';
import { ApiError } from '../../errors.js';
import { halfCharactersIn, refuseHalfCharacters } from '../half-characters.js';

const HALF = 'a\ud83d';

describe('where a JSON body has half a character', () => {
  it.each([undefined, null, 1, true, 'whole 😀', {}, [], { a: ['😀', { b: null }] }])(
    'is nowhere in %j',
    (body) => {
      expect(halfCharactersIn(body)).toEqual([]);
    },
  );

  it.each([
    ['the body itself', HALF, ['body']],
    ['a field', { title: HALF }, ['body.title']],
    ['a list', { a: ['whole', HALF] }, ['body.a.1']],
    ['any depth', { a: [{ b: { c: HALF } }] }, ['body.a.0.b.c']],
    ['several fields', { a: HALF, b: 1, c: HALF }, ['body.a', 'body.c']],
  ])('is said by path: %s', (_, body, paths) => {
    expect(halfCharactersIn(body)).toEqual(paths);
  });

  // The path goes into the answer, so it holds only names that are easy to read there.
  it.each([
    ['is cut in half itself', { custom: { [HALF]: 'x' } }],
    ['is cut in half, as its value is', { custom: { [HALF]: HALF } }],
    ['is no plain name', { custom: { 'a b\n': HALF } }],
    ['is very long', { custom: { ['k'.repeat(1000)]: HALF } }],
    ['leads to one deeper down', { custom: { 'a b': { c: [HALF] } } }],
  ])('is where the object is when a key %s', (_, body) => {
    expect(halfCharactersIn(body)).toEqual(['body.custom']);
  });

  it('is said for the first few only', () => {
    const many = Array.from({ length: 1000 }, () => HALF);
    expect(halfCharactersIn(many)).toEqual(['body.0', 'body.1', 'body.2', 'body.3', 'body.4']);
  });

  it('is found at a depth no call stack would take', () => {
    let deep: unknown = HALF;
    for (let level = 0; level < 40_000; level += 1) {
      deep = [deep];
    }
    expect(halfCharactersIn(deep)).toHaveLength(1);
  });
});

describe('a JSON body', () => {
  it.each([undefined, 'whole 😀', { a: [{ b: '😀' }] }])(
    'is taken when it is whole: %j',
    (body) => {
      expect(() => refuseHalfCharacters(body)).not.toThrow();
    },
  );

  it.each([HALF, [HALF], { a: { [HALF]: 1 } }, { a: [{ b: 1 }, { b: HALF }] }])(
    'is refused with half a character in it, and the answer does not repeat it: %j',
    (body) => {
      const details = halfCharactersIn(body).map((path) => ({
        path,
        message: 'A character is cut in half',
      }));
      expect(() => refuseHalfCharacters(body)).toThrow(
        new ApiError('validation_failed', 'Some of the input is not valid', details),
      );
      expect(details).toHaveLength(1);
    },
  );
});
