// PKWARE's APPNOTE, 4.3.7, 4.3.12 and 4.3.16. No ZIP64: every zip written here is far below 4 GB.
export const LOCAL = 0x04034b50;
export const CENTRAL = 0x02014b50;
const END = 0x06054b50;
export const VERSION = 20;

export type Field = [value: number, length: 2 | 4];

/** Little-endian numbers one after the other, each with its length in bytes. */
export function bytes(...fields: Field[]): Buffer {
  const all = Buffer.alloc(fields.reduce((sum, [, length]) => sum + length, 0));
  let at = 0;
  for (const [value, length] of fields) {
    at = all.writeUIntLE(value, at, length);
  }
  return all;
}

/** What a zip ends with: how many files it has, and where the list of them is. */
export const endRecord = (count: number, listBytes: number, listAt: number): Buffer =>
  bytes([END, 4], [0, 4], [count, 2], [count, 2], [listBytes, 4], [listAt, 4], [0, 2]);
