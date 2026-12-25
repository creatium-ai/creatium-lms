import { describe, expect, it } from 'vitest';
import { dashAlike } from '../dashAlike';

const lines = (...colors: string[]) =>
  dashAlike(colors.map((color, i) => ({ key: `line-${i}`, label: `Line ${i}`, color })));
const dashes = (...colors: string[]) => lines(...colors).map(({ dash }) => dash);

describe('dashAlike', () => {
  // The first two chart colours of a brand, after they are made dark enough to read.
  it.each([
    { brand: 'gold twice', colors: ['#7F5E19', '#7F5E19'] },
    { brand: 'gold, and Maker gold', colors: ['#855E15', '#7F5E19'] },
    { brand: 'red', colors: ['#C3102D', '#C3102D'] },
    { brand: 'gray', colors: ['#646464', '#636363'] },
    { brand: 'yellow', colors: ['#706500', '#746800'] },
    { brand: 'dark red and orange', colors: ['#7A1F2B', '#AF3B0B'] },
  ])('dashes the second line of a brand of $brand', ({ colors }) => {
    expect(dashes(...colors)).toEqual([undefined, '6 4']);
  });

  it.each([
    { brand: 'Maker', colors: ['#10515A', '#A9803E'] },
    { brand: 'gold and teal', colors: ['#7F5E19', '#10515A'] },
    { brand: 'blue and pink', colors: ['#00678E', '#BE0071'] },
  ])('leaves the lines of $brand whole', ({ colors }) => {
    expect(dashes(...colors)).toEqual([undefined, undefined]);
  });

  it('gives a third line of the same colour other dashes', () => {
    expect(dashes('#7F5E19', '#7F5E19', '#7F5E19')).toEqual([undefined, '6 4', '2 3']);
  });

  it('compares colours that are not hex by their name', () => {
    expect(dashes('teal', 'gold', 'teal')).toEqual([undefined, undefined, '6 4']);
  });
});
