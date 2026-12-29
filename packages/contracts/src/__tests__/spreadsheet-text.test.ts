import { describe, expect, it } from 'vitest';
import { spreadsheetText, textOfCell } from '../spreadsheet-text.js';

describe('text for a cell of a spreadsheet', () => {
  it.each([
    ['=1+1', "'=1+1"],
    ['  @A1', "  '@A1"],
    ['\uff1d1', "'\uff1d1"],
    ['Sales;=1+1;-2', "Sales;'=1+1;'-2"],
    ['Sales, =1+1', "Sales, '=1+1"],
    ['Sales\t=1+1', "Sales\t'=1+1"],
    ['Sales"=1+1', `Sales"'=1+1`],
  ])('marks %j where it could run, and reads it back', (text, cell) => {
    expect(spreadsheetText(text)).toBe(cell);
    expect(textOfCell(cell)).toBe(text);
  });

  it.each(['', 'Maria Santos', 'maria+test@example.test', 'a = b', "'90s music"])(
    'leaves %j as it is',
    (text) => {
      expect(spreadsheetText(text)).toBe(text);
    },
  );

  it.each(["'Abd al-Rahman", "O'Neil", "''90s", "'", "'Sales = 1", "Rock 'n' roll", "a'-b"])(
    'leaves the apostrophe of %j',
    (text) => {
      expect(textOfCell(text)).toBe(text);
      expect(textOfCell(spreadsheetText(text))).toBe(text);
    },
  );
});
