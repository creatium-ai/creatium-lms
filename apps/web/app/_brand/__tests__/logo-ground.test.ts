// @vitest-environment node
import { expect, it } from 'vitest';
import { isPale } from '../logo-ground';

type Rgba = [number, number, number, number];
const pixels = (...parts: [Rgba, number][]): number[] =>
  parts.flatMap(([color, count]) => Array.from({ length: count }, () => color).flat());

const WHITE: Rgba = [255, 255, 255, 255];
const PALE_YELLOW: Rgba = [255, 240, 150, 255];
const BLUE: Rgba = [20, 60, 200, 255];
const BLACK: Rgba = [0, 0, 0, 255];
const CLEAR_WHITE: Rgba = [255, 255, 255, 0];
const CLEAR_BLACK: Rgba = [0, 0, 0, 0];

it.each([
  ['white', pixels([WHITE, 100])],
  ['white on nothing', pixels([WHITE, 40], [CLEAR_BLACK, 400])],
  ['pale yellow', pixels([PALE_YELLOW, 100])],
  ['white with a dot of color', pixels([WHITE, 90], [BLUE, 10])],
])('cannot be seen on a light tile: %s', (_name, logo) => {
  expect(isPale(logo)).toBe(true);
});

it.each([
  ['blue', pixels([BLUE, 100])],
  ['black on nothing', pixels([BLACK, 40], [CLEAR_WHITE, 400])],
  ['blue with white words', pixels([BLUE, 70], [WHITE, 30])],
  ['empty', pixels([CLEAR_WHITE, 100])],
  ['nothing', []],
])('can be seen on a light tile, or shows nothing: %s', (_name, logo) => {
  expect(isPale(logo)).toBe(false);
});

/** `w` is white as a thin letter is read once the logo is made small: not quite solid. */
const INK: Record<string, Rgba> = {
  '.': CLEAR_BLACK,
  W: WHITE,
  w: [255, 255, 255, 150],
  B: BLUE,
  K: BLACK,
};
/** A logo drawn row by row, and how wide it is. */
const picture = (...rows: string[]) =>
  [rows.flatMap((row) => [...row].flatMap((ink) => INK[ink] ?? [])), rows[0]?.length ?? 0] as const;

it.each([
  ['a dark mark and white words', picture('KKKK.W.W.WWW', 'KKKK.WWW..W.', 'KKKK.W.W.WWW')],
  ['a dark mark and thin white words', picture('KKKK.w.w.www', 'KKKK.www..w.', 'KKKK.w.w.www')],
])('would lose its words on a light tile: %s', (_name, [logo, width]) => {
  expect(isPale(logo, width)).toBe(true);
});

it.each([
  ['white words inside a blue badge', picture('.BBBBBBB.', 'BBWWWWWBB', '.BBBBBBB.')],
  ['a white sheet with a black mark', picture('WWWWW', 'WKKKW', 'WKKKW', 'WKKKW', 'WWWWW')],
  ['a blue mark with a small white light', picture('.BBBB.', 'BBBBBB', 'BBBBBW', '.BBBB.')],
])('can be read on a light tile, pale parts and all: %s', (_name, [logo, width]) => {
  expect(isPale(logo, width)).toBe(false);
});
