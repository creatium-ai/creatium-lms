import { Buffer } from 'node:buffer';
import { activeRows } from './planner.mjs';

export function countOverdue(sites, now) {
  let count = 0;
  for (const site of sites) {
    const late = activeRows(site, now).filter((row) => Date.parse(row.dueAt) <= now);
    count += new Set(late.map((row) => row.course.id)).size;
  }
  return count;
}

// A tiny fixed typeface stays legible at taskbar size without a hidden window.
// Each octal digit describes a three-pixel row, top to bottom.
const glyphs = [
  '75557',
  '26227',
  '71747',
  '71717',
  '55711',
  '74717',
  '74757',
  '71111',
  '75757',
  '75717',
  '02720',
];

export function overlay(count) {
  const text = count > 99 ? '99+' : String(count);
  const scale = text.length === 3 ? 4 : 6;
  const pixels = Buffer.alloc(64 * 64 * 4);
  function color(x, y) {
    const col = Math.floor((x - 32) / scale + (text.length * 4 - 1) / 2);
    const row = Math.floor((y - 32) / scale + 2.5);
    const letter = text[Math.floor(col / 4)];
    const bits = glyphs[letter === '+' ? 10 : Number(letter)]?.[row];
    if (col % 4 !== 3 && Number(bits) & (4 >> (col % 4))) {
      return 0xffffffff;
    }
    return 0xffa4361f;
  }
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      if (Math.hypot(x - 31.5, y - 31.5) < 32) {
        pixels.writeUInt32LE(color(x, y), (y * 64 + x) * 4);
      }
    }
  }
  return pixels;
}
