import { expect, it } from 'vitest';
import { jsonBytes } from '../json-bytes.js';

it.each([
  [{ a: ['ü', 1, null, { b: true }], 'a"b': {}, c: [], d: 0.5, e: undefined }],
  ['\n'],
  [[]],
])('knows the bytes of the JSON of %j', (value) => {
  expect(jsonBytes(value)).toBe(Buffer.byteLength(JSON.stringify(value)));
});

it('counts a part again wherever it is', () => {
  const part = { words: 'x'.repeat(100) };
  const value = { first: part, all: [part, { again: part }] };
  expect(jsonBytes(value)).toBe(JSON.stringify(value).length);
});
