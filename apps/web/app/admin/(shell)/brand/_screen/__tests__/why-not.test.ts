// @vitest-environment node
import { expect, it } from 'vitest';
import { whyNot } from '../why-not';

const word = (value: number) => [value >> 8, value & 0xff];
const long = (value: number) => [...word(value >>> 16), ...word(value & 0xffff)];

const pngOf = (width: number, height: number) => [
  ...long(0x89504e47),
  ...long(0x0d0a1a0a),
  ...long(13),
  ...long(0x49484452),
  ...long(width),
  ...long(height),
];
/** With a Huffman table first, whose marker looks much like that of the size. */
const jpegOf = (width: number, height: number) => [
  ...word(0xffd8),
  ...[...word(0xffe1), ...word(6), ...long(0)],
  ...[...word(0xffc4), ...word(4), ...word(0)],
  ...[...word(0xffc2), ...word(17), 8, ...word(height), ...word(width)],
];
const fileOf = (bytes: number[]) => new File([new Uint8Array(bytes)], 'office');

it.each([
  ['a PNG with more pixels than a browser can hold', pngOf(30_000, 20_000), 'tooLarge'],
  ['a JPEG with more pixels than a browser can hold', jpegOf(30_000, 20_000), 'tooLarge'],
  ['a damaged PNG of a usual size', pngOf(4000, 3000), 'unreadable'],
  ['a damaged JPEG of a usual size', jpegOf(4000, 3000), 'unreadable'],
  ['a PNG cut off before its size', pngOf(30_000, 20_000).slice(0, 18), 'unreadable'],
  ['a JPEG cut off before its size', jpegOf(30_000, 20_000).slice(0, 24), 'unreadable'],
  ['a file that is no picture', long(0x68656c6c), 'unreadable'],
  ['an empty file', [], 'unreadable'],
] as const)('gives the reason for %s', async (_what, bytes, why) => {
  expect(await whyNot(fileOf([...bytes]))).toBe(why);
});

it('gives the usual words for a file that is gone', async () => {
  const gone = fileOf([]);
  gone.slice = () => ({ arrayBuffer: () => Promise.reject(new Error('gone')) }) as never;
  expect(await whyNot(gone)).toBe('unreadable');
});
