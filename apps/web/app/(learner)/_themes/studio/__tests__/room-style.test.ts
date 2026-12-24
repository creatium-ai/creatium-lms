import { expect, it } from 'vitest';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import { roomStyle } from '../room-style';

it('gives learners the button color, and dark glass in the hue of the menu', () => {
  const style = roomStyle({ mainColor: '#7A1F2B', accentColor: '#C2410C' });
  expect(style['--solid']).toBe('#C2410C');
  const tint = (style['--tint'] ?? '').split(' ').map(Number);
  expect(tint).toHaveLength(3);
  expect(Math.max(...tint)).toBeLessThan(40);
});

it('leaves the theme as it is for the standard colors', () => {
  expect(roomStyle(null)).toEqual({});
  expect(roomStyle(STANDARD_LOOK)).toEqual({});
});
