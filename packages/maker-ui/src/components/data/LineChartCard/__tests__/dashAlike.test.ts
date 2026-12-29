import { describe, expect, it } from 'vitest';
import { ALIKE, APART, GOLD_TWICE } from '../../../../theme/__tests__/lineColours.data';
import { dashAlike } from '../dashAlike';

const lines = (...colors: string[]) =>
  dashAlike(colors.map((color, i) => ({ key: `line-${i}`, label: `Line ${i}`, color })));
const dashes = (...colors: string[]) => lines(...colors).map(({ dash }) => dash);

describe('dashAlike', () => {
  it.each(ALIKE)('dashes the second line of a brand of $brand', ({ colours }) => {
    expect(dashes(...colours)).toEqual([undefined, '6 4']);
  });

  it.each(APART)('leaves the lines of $brand whole', ({ colours }) => {
    expect(dashes(...colours)).toEqual([undefined, undefined]);
  });

  it('dashes a muted line, also one whose colour is apart from the others', () => {
    const series = [
      { key: 'done', label: 'Done', color: 'teal' },
      { key: 'all', label: 'All', color: 'grey', muted: true },
      { key: 'late', label: 'Late', color: 'gold' },
    ];
    expect(dashAlike(series).map(({ dash }) => dash)).toEqual([undefined, '6 4', undefined]);
  });

  it('gives a third line of the same colour other dashes', () => {
    expect(dashes(...GOLD_TWICE, GOLD_TWICE[0])).toEqual([undefined, '6 4', '2 3']);
  });

  it('compares colours that are not hex by their name', () => {
    expect(dashes('teal', 'gold', 'teal')).toEqual([undefined, undefined, '6 4']);
  });
});
