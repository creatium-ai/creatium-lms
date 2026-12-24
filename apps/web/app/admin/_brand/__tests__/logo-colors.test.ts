// @vitest-environment node
import { expect, it } from 'vitest';
import { colorsIn } from '../logo-colors';

type Rgba = [number, number, number, number];
const pixels = (...parts: [Rgba, number][]): number[] =>
  parts.flatMap(([color, count]) => Array.from({ length: count }, () => color).flat());

const RED: Rgba = [200, 30, 40, 255];
const DARK_RED: Rgba = [150, 20, 30, 255];
const BLUE: Rgba = [20, 60, 200, 255];
const GREEN: Rgba = [20, 150, 60, 255];
const GOLD: Rgba = [220, 160, 40, 255];
const WHITE: Rgba = [255, 255, 255, 255];
const GRAY: Rgba = [120, 120, 122, 255];
const CLEAR: Rgba = [200, 30, 40, 0];

it('gives the three largest colors, and one of each kind', () => {
  const logo = pixels(
    [WHITE, 900],
    [BLUE, 300],
    [RED, 200],
    [DARK_RED, 100],
    [GREEN, 90],
    [GOLD, 80],
  );
  expect(colorsIn(logo)).toEqual(['#143CC8', '#C81E28', '#14963C']);
});

it('leaves out what is not seen, and what is only a speck', () => {
  expect(colorsIn(pixels([CLEAR, 500], [BLUE, 400], [RED, 5]))).toEqual(['#143CC8']);
});

it('gives nothing for a black, white or empty logo', () => {
  expect(colorsIn(pixels([WHITE, 100], [GRAY, 100], [[0, 0, 0, 255], 100]))).toEqual([]);
  expect(colorsIn(pixels([CLEAR, 100]))).toEqual([]);
  expect(colorsIn([])).toEqual([]);
});
