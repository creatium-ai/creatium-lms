import { describe, expect, it } from 'vitest';
import { spreadsheetText } from '../spreadsheet-text.js';

describe('text for a cell of a spreadsheet', () => {
  it.each([
    ['=1+1', "'=1+1"],
    ['  @A1', "  '@A1"],
    ['\uff1d1', "'\uff1d1"],
    ['Sales;=1+1;-2', "Sales;'=1+1;'-2"],
    ['Sales, =1+1', "Sales, '=1+1"],
    ['Sales\t=1+1', "Sales\t'=1+1"],
    ['Sales"=1+1', `Sales"'=1+1`],
  ])('marks %j where it could run', (text, cell) => {
    expect(spreadsheetText(text)).toBe(cell);
  });

  it.each(['', 'Maria Santos', 'maria+test@example.test', 'a = b', "'90s music"])(
    'leaves %j as it is',
    (text) => {
      expect(spreadsheetText(text)).toBe(text);
    },
  );
});
