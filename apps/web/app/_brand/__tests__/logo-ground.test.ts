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
