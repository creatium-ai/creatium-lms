import { describe, expect, it } from 'vitest';
import { moduleName, NO_NAME, ownName } from '../module-name';

describe('what a module is called', () => {
  it('is its own name where it has one', () => {
    expect(ownName('The basics')).toBe('The basics');
    expect(moduleName(' The basics ', 2)).toBe('The basics');
    expect(moduleName('Untitled masterpieces', 2)).toBe('Untitled masterpieces');
  });

  it.each([null, '', ' ', NO_NAME, 'Untitled', ' Untitled '])(
    'is its place where the stored name is %j',
    (stored) => {
      expect(ownName(stored)).toBe('');
      expect(moduleName(stored, 2)).toBe('Module 2');
    },
  );
});
