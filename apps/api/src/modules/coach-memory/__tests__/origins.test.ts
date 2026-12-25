import { expect, it, vi } from 'vitest';
import { coachOrigins, isFrom } from '../origins.js';

const read = (value: string | undefined, log: (line: string) => void = vi.fn()) => [
  ...coachOrigins({ COACH_MEMORY_ORIGINS: value }, log),
];

it('reads the sites, and takes this machine without https', () => {
  expect(read('https://a.example, http://localhost:4000,')).toEqual([
    'https://a.example',
    'http://localhost:4000',
  ]);
});

it.each([undefined, '', ' , '])('is off without one: %j', (value) => {
  const log = vi.fn();
  expect(read(value, log)).toEqual([]);
  expect(log).not.toHaveBeenCalled();
});

it.each(['http://a.example', 'https://a.example/x', 'https://*.example', 'secret-value', '*'])(
  'is off for all when one does not fit, and does not repeat it: %s',
  (value) => {
    const log = vi.fn();
    expect(read(`https://b.example,${value}`, log)).toEqual([]);
    expect(log).toHaveBeenCalledOnce();
    expect(String(log.mock.calls[0])).toContain('COACH_MEMORY_ORIGINS');
    expect(String(log.mock.calls[0])).not.toContain(value === '*' ? 'b.example' : value);
  },
);

it('knows an address by its whole site', () => {
  const origins = new Set(['https://a.example']);
  expect(isFrom(origins, 'https://a.example/i/1?x=2')).toBe(true);
  expect(isFrom(origins, 'https://a.example.evil.test/i/1')).toBe(false);
  expect(isFrom(origins, 'https://a.example:8443/')).toBe(false);
  expect(isFrom(origins, 'https://a.example@evil.test/')).toBe(false);
  expect(isFrom(origins, 'nowhere')).toBe(false);
});
