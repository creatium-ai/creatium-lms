// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  numberEntries,
  pageTurned,
  placeOf,
  rangeText,
  readNumbers,
  type Numbered,
  type PageSize,
} from '../page-numbers';

const at = (after: string | null, page: number | null, size: PageSize = 50): Numbered => ({
  after,
  page,
  size,
});

describe('the page and its size in the address', () => {
  it.each([
    [{}, null, null, 50],
    [{ size: '25' }, null, null, 25],
    [{ size: '100', page: '3' }, 'c3', 3, 100],
  ])('reads %j', (params, after, page, size) => {
    expect(readNumbers(params, after)).toEqual({ page, size });
  });

  it.each(['30', '0', 'many', '-25'])('drops a size nobody can choose: %s', (size) => {
    expect(readNumbers({ size }, null).size).toBe(50);
  });

  it.each(['1', '0', '2.5', 'x', '-3'])('does not know a page that cannot be: %s', (page) => {
    expect(readNumbers({ page }, 'c2').page).toBeNull();
  });

  it('writes only what is not said by itself', () => {
    expect(numberEntries(at(null, null))).toEqual([]);
    expect(numberEntries(at(null, 4, 25))).toEqual([['size', '25']]);
    expect(numberEntries(at('c2', 2, 100))).toEqual([
      ['size', '100'],
      ['page', '2'],
    ]);
  });

  it('starts with the size a list calls its own, which its address need not say', () => {
    expect(readNumbers({}, null, 25).size).toBe(25);
    expect(readNumbers({ size: '30' }, null, 25).size).toBe(25);
    expect(readNumbers({ size: '50' }, null, 25).size).toBe(50);
    expect(numberEntries(at(null, null, 25), 25)).toEqual([]);
    expect(numberEntries(at(null, null, 50), 25)).toEqual([['size', '50']]);
  });
});

describe('turning a page', () => {
  it.each([
    ['next', at(null, null), 'c2', 2],
    ['next', at('c2', 2), 'c3', 3],
    ['back', at('c3', 3), 'c2', 2],
    ['back', at('c2', 2), null, null],
    ['next', at('c2', null), 'c3', null],
  ] as const)('%s from %j', (step, from, after, page) => {
    expect(pageTurned(from, step, after)).toEqual({ ...from, after, page });
  });
});

describe('where the rows on screen are', () => {
  const place = (state: Numbered, rows: number, next: string | null, total?: number) =>
    placeOf(state, { rows, next, total });

  it('is counted from the page and its size', () => {
    expect(place(at(null, null), 50, 'c2', 144)).toEqual({ page: 1, total: 144, from: 1, to: 50 });
    expect(place(at('c3', 3), 44, null, 144)).toEqual({ page: 3, total: 144, from: 101, to: 144 });
  });

  it('has no total when the API gave none, and there is a next page all the same', () => {
    expect(place(at('c2', 2, 25), 25, 'c3')).toEqual({ page: 2, total: null, from: 26, to: 50 });
  });

  it('knows the total of a list that ends here, whether the API counted or not', () => {
    expect(place(at('c2', 2), 37, null)).toEqual({ page: 2, total: 87, from: 51, to: 87 });
  });

  it('is not known for a link from before pages had numbers', () => {
    expect(place(at('c2', null), 50, 'c3', 144)).toBeNull();
  });

  it('is put right where the address says a page that cannot be', () => {
    expect(place(at('c9', 9), 44, null, 144)?.page).toBe(3);
    expect(place(at('c2', 9), 50, 'c3', 144)?.page).toBe(2);
  });

  it('counts a next page that came after the total was taken', () => {
    expect(place(at(null, null), 50, 'c2', 50)?.total).toBe(51);
  });
});

describe('the range in words', () => {
  it.each([
    [{ from: 1, to: 50, total: 1240 }, '1–50 of 1,240'],
    [{ from: 1, to: 50, total: null }, '1–50'],
    [{ from: 51, to: 51, total: 51 }, '51 of 51'],
  ])('%j', (range, text) => {
    expect(rangeText(range)).toBe(text);
  });
});
