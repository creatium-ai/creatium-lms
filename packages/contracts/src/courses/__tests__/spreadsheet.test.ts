import { describe, expect, it } from 'vitest';
import {
  SPREADSHEET_COLUMNS,
  SPREADSHEET_REASONS,
  spreadsheetFaultMessage,
  type SpreadsheetFault,
} from '../spreadsheet.js';

const say = (fault: Partial<SpreadsheetFault>) =>
  spreadsheetFaultMessage({ line: 7, column: null, reason: 'extra_cells', ...fault });

describe('what a fault asks for', () => {
  it.each([
    [{ column: 'address', reason: 'missing' }, 'Fill in the address.'],
    [{ column: 'category', reason: 'too_long' }, 'Use at most 60 characters for the category.'],
    [
      { column: 'module', reason: 'module_on_some_lines' },
      'Fill in the module on every line of this course.',
    ],
    [
      { column: 'category', reason: 'differs', otherLine: 3 },
      'Use the same category as on line 3, or leave it empty.',
    ],
    [{ column: 'kind', reason: 'unknown_kind' }, 'Use link, coach, roleplay or assessment.'],
    [{ column: 'address', reason: 'not_https' }, 'Give an address that starts with https://.'],
  ] as const)('%j', (fault, words) => {
    expect(say(fault)).toBe(words);
  });

  it('is a whole sentence for every reason and every column', () => {
    for (const reason of SPREADSHEET_REASONS) {
      for (const column of SPREADSHEET_COLUMNS) {
        expect(say({ reason, column, otherLine: 3 })).toMatch(/^[A-Z][^{}]+\.$/);
        expect(say({ reason, column, otherLine: 3 })).not.toMatch(/undefined|null|NaN/);
      }
    }
  });
});
