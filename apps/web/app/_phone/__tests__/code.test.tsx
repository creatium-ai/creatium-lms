import { cleanup, render, screen } from '@testing-library/react';
import { encode } from 'uqr';
import { afterEach, expect, it } from 'vitest';
import { PhoneCode } from '../Code';

afterEach(cleanup);
const HOME = 'https://learn.example.org/example-school';

it('draws the address of the company, square by square, with an empty edge', () => {
  render(<PhoneCode address={HOME} />);
  const drawing = screen.getByRole('img', {
    name: 'Code that opens learn.example.org/example-school',
  });
  const { data, size } = encode(HOME, { ecc: 'M', border: 4 });
  const path = drawing.querySelector('path')?.getAttribute('d') ?? '';
  const squares = new Set(Array.from(path.matchAll(/M(\d+) (\d+)h/g), ([, x, y]) => `${x} ${y}`));
  expect(data.map((row, y) => row.map((_, x) => squares.has(`${x} ${y}`)))).toEqual(data);
  expect(data.slice(0, 4).flat()).not.toContain(true);
  expect(drawing.getAttribute('viewBox')).toBe(`0 0 ${size} ${size}`);
});
