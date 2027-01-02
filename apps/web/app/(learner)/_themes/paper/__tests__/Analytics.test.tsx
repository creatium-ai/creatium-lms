import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, isInaccessible, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Chart } from '../../_shared/analytics-parts';
import { withLook } from '../../_shared/look';
import { LOOK } from '../look';

afterEach(cleanup);

it('keeps zero months in reading order on a phone without drawing the zero', () => {
  // Use the original class names and activate the phone rules since jsdom has no viewport.
  const css = readFileSync(join(__dirname, '../analytics.module.css'), 'utf8');
  const analytics = { chart: 'chart', plot: 'plot', mark: 'mark' };
  const PaperChart = withLook({ ...LOOK, analytics }, Chart);
  const points = [
    { id: 'oct', label: 'Oct', value: 3 },
    { id: 'nov', label: 'Nov', value: 0 },
    { id: 'dec', label: 'Dec', value: 5 },
  ];
  render(
    <>
      <style>{css.replace('@media (width < 700px)', '@media screen')}</style>
      <PaperChart kind="bars" points={points} top={6} />
    </>,
  );

  const values = screen.getAllByRole('listitem').map((month) => month.querySelector('b')!);
  const readable = values.filter((value) => !isInaccessible(value));
  expect(readable.map((value) => value.textContent)).toEqual(['3', '0', '5']);
  expect(getComputedStyle(values[1]!).clipPath).toBe('inset(50%)');
});
