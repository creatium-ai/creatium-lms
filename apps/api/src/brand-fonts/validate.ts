import { FONT_LIMIT } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { aligned, checkTail, Directory, flavor, InvalidFont, requireFont } from './directory.js';
import { checkWoff2 } from './woff2.js';

function fixedTable(bytes: Buffer, at: number, web: boolean) {
  const tag = bytes.toString('latin1', at, at + 4);
  const offset = bytes.readUInt32BE(at + (web ? 4 : 8));
  const size = bytes.readUInt32BE(at + 12);
  const stored = web ? bytes.readUInt32BE(at + 8) : size;
  requireFont(stored > 0 && stored <= size);
  return { tag, size, offset, end: offset + stored };
}

function checkTables(bytes: Buffer, web: boolean): 'font/ttf' | 'font/otf' {
  const kind = flavor(bytes, web ? 4 : 0);
  const directory = new Directory(bytes.readUInt16BE(web ? 12 : 4));
  const start = web ? 44 : 12;
  const step = web ? 20 : 16;
  const end = start + directory.count * step;
  const ranges = [];
  for (let i = start; i < end; i += step) {
    const table = fixedTable(bytes, i, web);
    directory.add(table.tag, table.size);
    ranges.push(table);
  }
  const last = checkRanges(ranges, end, bytes.length);
  directory.finish(kind, web ? bytes.readUInt32BE(16) : undefined);
  if (web) {
    checkTail(bytes, 24, last);
  } else {
    requireFont(bytes.length <= aligned(last));
  }
  return kind;
}

function checkRanges(rows: { offset: number; end: number }[], start: number, limit: number) {
  let next = start;
  for (const row of rows.sort((a, b) => a.offset - b.offset)) {
    requireFont(row.offset >= next && row.offset % 4 === 0 && row.end <= limit);
    next = row.end;
  }
  return next;
}

/** Derive the media type from the input bytes. A filename or caller's MIME type cannot select it. */
export function fontType(bytes: Buffer) {
  try {
    requireFont(bytes.length >= 12 && bytes.length <= FONT_LIMIT);
    const magic = bytes.toString('latin1', 0, 4);
    if (magic !== 'wOFF' && magic !== 'wOF2') {
      return checkTables(bytes, false);
    }
    requireFont(bytes.readUInt32BE(8) === bytes.length && bytes.readUInt16BE(14) === 0);
    if (magic === 'wOFF') {
      checkTables(bytes, true);
      return 'font/woff' as const;
    }
    checkWoff2(bytes);
    return 'font/woff2' as const;
  } catch (error) {
    if (!(error instanceof InvalidFont || error instanceof RangeError)) {
      throw error;
    }
    throw new ApiError('validation_failed', 'Choose a valid WOFF2, WOFF, TTF or OTF font.');
  }
}
