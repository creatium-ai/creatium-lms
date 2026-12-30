import { expect, it } from 'vitest';
import { sortWarnings } from '../warnings';

it('sorts what was noticed by who it is for', () => {
  const sorted = sortWarnings([
    'external-url',
    'sequencing-rules-not-enforced',
    'rollup-rules-not-enforced',
    'missing-title',
    'missing-title',
    'toString',
  ]);
  expect(sorted.told).toEqual([expect.stringMatching(/another web site/)]);
  expect(sorted.rules).toBe(true);
  expect(sorted.technical).toEqual(['missing-title', 'toString']);
});

it('takes rules about the order of lessons for rules, in SCORM 1.2 too', () => {
  expect(sortWarnings(['prerequisites-not-enforced'])).toMatchObject({
    rules: true,
    technical: [],
  });
});

it('tells the author that hidden lessons were left out', () => {
  expect(sortWarnings(['hidden-lesson-left-out'])).toMatchObject({
    told: [expect.stringMatching(/hidden/)],
    technical: [],
  });
});

it('says once what several codes mean alike', () => {
  expect(sortWarnings(['launch-on-web', 'href-on-web']).told).toHaveLength(1);
});

it('has nothing to say about a clean package', () => {
  expect(sortWarnings([])).toEqual({ told: [], rules: false, technical: [] });
});

it('explains which rules apply and why others do not', () => {
  const messages = [
    'We follow the rule for "Quiz".',
    'We cannot follow the rule for "Exam" because a lesson is missing.',
  ];
  expect(sortWarnings(messages.map((m) => 'prerequisite:' + m))).toEqual({
    told: messages,
    rules: false,
    technical: [],
  });
});
