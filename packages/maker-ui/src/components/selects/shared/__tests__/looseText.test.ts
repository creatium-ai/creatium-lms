import { afterEach, expect, it, vi } from 'vitest';
import { looseText } from '../looseText';

afterEach(() => {
  vi.restoreAllMocks();
});

it('gives the same small letters in a Turkish browser', () => {
  vi.spyOn(String.prototype, 'toLocaleLowerCase').mockImplementation(function (this: string) {
    return this.replaceAll('I', 'ı').toLowerCase();
  });
  expect(looseText('Introduction')).toContain(looseText('intro'));
  expect(looseText('INTRO')).toBe('intro');
});
