import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../errors.js';
import { fontType } from '../validate.js';

const shipped = readFileSync(
  new URL('../../../../web/public/assets/site/fonts/inter.woff2', import.meta.url),
);

/** Artificial table contents. Only the directory and bounds are inspected on the server. */
function directory(kind: 'ttf' | 'otf' | 'woff') {
  const web = kind === 'woff';
  const tags = ['head', 'hhea', 'hmtx', 'maxp', 'name', 'cmap', 'OS/2', 'post'];
  tags.push(...(kind === 'otf' ? ['CFF '] : ['glyf', 'loca']));
  const start = web ? 44 : 12;
  const step = web ? 20 : 16;
  const data = start + step * tags.length;
  const bytes = Buffer.alloc(data + tags.length * 4);
  bytes.writeUInt32BE(kind === 'otf' ? 0x4f54544f : 0x00010000, web ? 4 : 0);
  bytes.writeUInt16BE(tags.length, web ? 12 : 4);
  if (web) {
    bytes.write('wOFF');
    bytes.writeUInt32BE(bytes.length, 8);
    bytes.writeUInt32BE(12 + tags.length * 20, 16);
  }
  tags.forEach((tag, i) => {
    const entry = start + i * step;
    bytes.write(tag, entry);
    bytes.writeUInt32BE(data + i * 4, entry + (web ? 4 : 8));
    bytes.writeUInt32BE(4, entry + 12);
    if (web) {
      bytes.writeUInt32BE(4, entry + 8);
    }
  });
  return bytes;
}

describe('company font directory checks', () => {
  it.each(['woff', 'ttf', 'otf'] as const)('recognizes a bounded %s directory', (format) => {
    expect(fontType(directory(format))).toBe('font/' + format);
  });

  it('accepts the shipped Inter WOFF2 without decompressing it', () => {
    expect(fontType(shipped)).toBe('font/woff2');
  });

  it.each([
    Buffer.alloc(0),
    Buffer.from('<svg>'),
    Buffer.alloc(4096),
    shipped.subarray(0, 15),
    shipped.subarray(0, shipped.length - 8),
    directory('woff').subarray(0, 52),
    directory('otf').subarray(0, 128),
    Buffer.alloc(2 * 1024 * 1024 + 1),
  ])('refuses truncated or unrelated content at case %#', (bytes) => {
    expect(() => fontType(bytes)).toThrow(ApiError);
  });

  it.each([
    [12, 0],
    [12, 0x00ff0000],
    [16, 0xfffffffe],
    [20, shipped.length],
    [28, 36],
    [40, 4096],
    [48, 0x80808080],
    [49, 0xffffffff],
  ])('requires a bounded WOFF2 directory and payload at case %#', (at, value) => {
    const bytes = Buffer.from(shipped);
    bytes.writeUInt32BE(value, at);
    expect(() => fontType(bytes)).toThrow(ApiError);
  });

  it('rejects overlapping data, a repeated tag and a table outside the file', () => {
    const overlap = directory('ttf');
    overlap.writeUInt32BE(overlap.readUInt32BE(20), 36);
    const duplicate = directory('woff');
    duplicate.write('head', 64);
    const outside = directory('otf');
    outside.writeUInt32BE(outside.length, 20);
    for (const bytes of [overlap, duplicate, outside]) {
      expect(() => fontType(bytes)).toThrow(ApiError);
    }
  });
});
