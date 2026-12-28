import { expect, it } from 'vitest';
import { overflowFor } from '../ToolRow';

it('keeps whole groups in priority order, reserving space for Add and More', () => {
  const widths = new Map([
    ['style', 100],
    ['marks', 110],
    ['align', 140],
    ['spacing', 130],
    ['indent', 75],
    ['plain', 40],
    ['plus', 40],
    ['more', 40],
  ] as const);
  const moved = (width: number) => [...overflowFor(widths, width)];
  expect(moved(675)).toEqual([]);
  expect(moved(674)).toEqual(['plain']);
  expect(moved(635)).toEqual(['plain']);
  expect(moved(634)).toEqual(['plain', 'spacing']);
  expect(moved(504)).toEqual(['plain', 'spacing', 'indent']);
  expect(moved(290)).toEqual(['plain', 'spacing', 'indent', 'align']);
  expect(moved(80)).toEqual(['plain', 'spacing', 'indent', 'align', 'style', 'marks']);
  expect(moved(675)).toEqual([]);
});
