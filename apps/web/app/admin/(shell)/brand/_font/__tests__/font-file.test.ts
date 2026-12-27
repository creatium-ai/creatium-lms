import { describe, expect, it, vi } from 'vitest';
import { matchesHeader, readFont } from '../font-file';

function directory(signature: number, length: number): DataView {
  const header = new DataView(new ArrayBuffer(length));
  header.setUint32(0, signature);
  return header;
}

function webFont(signature: number): DataView {
  const data = directory(signature, 68);
  data.setUint32(8, 68);
  data.setUint16(12, 1);
  data.setUint32(16, 32);
  return data;
}

describe('local font preflight before decoding', () => {
  it.each([
    ['otf', 0x4f54544f],
    ['ttf', 0x00010000],
  ] as const)('bounds %s tables', (ext, magic) => {
    const data = directory(magic, 32);
    data.setUint16(4, 1);
    data.setUint32(20, 28);
    data.setUint32(24, 4);
    expect(matchesHeader(data.buffer, ext)).toBe(true);
    data.setUint32(24, 5);
    expect(matchesHeader(data.buffer, ext)).toBe(false);
    data.setUint32(20, 8);
    expect(matchesHeader(data.buffer, ext)).toBe(false);
    data.setUint16(4, 129);
    expect(matchesHeader(data.buffer, ext)).toBe(false);
  });

  it('checks WOFF file length and directory offsets', () => {
    const data = webFont(0x774f4646);
    data.setUint32(48, 64);
    data.setUint32(52, 4);
    expect(matchesHeader(data.buffer, 'woff')).toBe(true);
    data.setUint32(8, 69);
    expect(matchesHeader(data.buffer, 'woff')).toBe(false);
    data.setUint32(8, 68);
    data.setUint32(48, 65);
    expect(matchesHeader(data.buffer, 'woff')).toBe(false);
  });

  it('preflights the WOFF2 payload and declared expanded size', () => {
    const data = webFont(0x774f4632);
    data.setUint32(20, 18);
    expect(matchesHeader(data.buffer, 'woff2')).toBe(true);
    expect(matchesHeader(data.buffer, 'woff')).toBe(false);
    data.setUint32(20, 19);
    expect(matchesHeader(data.buffer, 'woff2')).toBe(false);
    data.setUint32(20, 18);
    data.setUint32(16, 17 * 1024 * 1024);
    expect(matchesHeader(data.buffer, 'woff2')).toBe(false);
    expect(matchesHeader(new ArrayBuffer(4), 'woff2')).toBe(false);
  });

  it('rejects a large file or unknown extension without reading it', async () => {
    const read = vi.fn();
    const large = new File([new ArrayBuffer(2 * 1024 * 1024 + 1)], 'large.ttf');
    await expect(readFont(Object.assign(large, { arrayBuffer: read }))).rejects.toThrow('2 MB');
    const other = new File(['x'], 'font.css');
    await expect(readFont(Object.assign(other, { arrayBuffer: read }))).rejects.toThrow('valid');
    expect(read).not.toHaveBeenCalled();
  });
});
