import { expect, it } from 'vitest';
import { addonHosts, isListed } from '../hosts.js';

const hosts = (value?: string) => addonHosts({ LTI_ADDON_HOSTS: value });

it('takes no add-ons until hosts are listed', () => {
  expect(hosts()).toEqual({ hosts: [] });
  expect(hosts(' , ')).toEqual({ hosts: [] });
  expect(hosts('Quiz.example.com, lab.example.org')).toEqual({
    hosts: ['quiz.example.com', 'lab.example.org'],
  });
});

it.each([
  'intranet',
  '*.example.com',
  'https://quiz.example.com',
  'quiz.example.com/a',
  '10.0.0.1',
])('is off as a whole with an entry that is no host: %s', (wrong) => {
  const read = hosts(`quiz.example.com,${wrong}`);
  expect(read.hosts).toEqual([]);
  expect(read.problem).toContain('LTI_ADDON_HOSTS');
  // It can be something pasted into the wrong line.
  expect(read.problem).not.toContain(wrong);
});

it('lists a host and those below it, and no name that only ends the same', () => {
  const listed = ['quiz.example.com'];
  expect(isListed('quiz.example.com', listed)).toBe(true);
  expect(isListed('eu.quiz.example.com', listed)).toBe(true);
  expect(isListed('otherquiz.example.com', listed)).toBe(false);
  expect(isListed('example.com', listed)).toBe(false);
  expect(isListed('quiz.example.com.evil.test', listed)).toBe(false);
});
