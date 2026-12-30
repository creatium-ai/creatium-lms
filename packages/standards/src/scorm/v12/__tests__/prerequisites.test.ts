import { expect, it } from 'vitest';
import { parsePrerequisite } from '../prerequisites.js';
import { meetsPrerequisite, impossibleRule } from '../evaluate.js';
import { LESSON_STATUSES } from '../vocabulary.js';

it.each([
  ['A', true],
  ['B', false],
  ['A|B&C', true],
  ['(A|B)&C', false],
  ['~(A&B)', true],
  ['{A,B}', false],
  ['2*{A,B,D}', true],
  ["B='f'", true],
  ['B<>"failed"', false],
  ['C="not attempted"', true],
  ['A="completed"', false],
  ['D="c"', true],
] as const)('evaluates %s', (script, expected) => {
  const result = parsePrerequisite(script);
  expect(
    result.ok &&
      meetsPrerequisite(
        result.rule,
        new Map([
          ['A', 'passed'],
          ['B', 'failed'],
          ['D', 'completed'],
        ]),
      ),
  ).toBe(expected);
  expect(result.ok).toBe(true);
});
it.each(LESSON_STATUSES)('accepts %s and its short form', (status) => {
  for (const value of [status, status[0].toUpperCase()]) {
    expect(parsePrerequisite('A="' + value + '"')).toEqual({ ok: true, rule: { id: 'A', status } });
  }
});
it.each([
  '',
  ' ',
  'A&',
  'A B',
  'A=passed',
  'A="unknown"',
  '{A,}',
  '2*{A}',
  '1*{A,A}',
  '~'.repeat(100) + 'A',
  '('.repeat(30) + 'A' + ')'.repeat(30),
  'A'.repeat(100000),
  'A()',
  'A||B',
  null,
  {},
])('refuses invalid input %#', (script) => {
  expect(parsePrerequisite(script).ok).toBe(false);
});
it.each(['A&~A', 'A="p"&A="c"', '~(A|B)&A'])('detects contradictions in %s', (script) => {
  const parsed = parsePrerequisite(script);
  expect(parsed.ok && impossibleRule(parsed.rule)).toBe('impossible');
});
