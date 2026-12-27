import type { AttemptProgress } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { aScore } from '../../../../../../test/scores';
import { toRow } from '../model';
import { isPartWay, standingOf } from '../standing';

const DAY = '2026-11-05T09:00:00.000Z';
const attempt = aLearner().attempt as AttemptProgress;
const at = (progress: number) => ({ attempt: { ...attempt, progress } });
const FAILED = { scores: [aScore({ scaled: 0.9 }), aScore({ verdict: 'failed', final: false })] };

const MARKED = {
  completedAt: DAY,
  completionMark: { byName: null, reason: 'On site', day: '2026-11-05' },
};

type Over = Parameters<typeof aLearner>[0];
const wordOf = (over?: Over): string => standingOf(toRow(aLearner(over))).word;

describe('the one word for a learner', () => {
  it.each<[string, Over]>([
    ['Not started', { attempt: null }],
    ['Started', at(0)],
    ['34%', at(0.34)],
    ['99%', at(1)],
    ['Done', { completedAt: DAY }],
    ['Done, by hand', MARKED],
    ['Overdue', { ...at(0.34), overdue: true }],
    ['Failed', FAILED],
    ['Removed', { removedAt: DAY }],
  ])('is %s', (word, over) => {
    expect(wordOf(over)).toBe(word);
    const signal = /^(Failed|Done|Overdue)/.exec(word)?.[0].toLowerCase();
    expect(standingOf(toRow(aLearner(over))).signal).toBe(signal);
  });

  it('says what needs a look before how far they are', () => {
    expect(wordOf({ ...FAILED, completedAt: DAY })).toBe('Failed');
    expect(wordOf({ ...FAILED, overdue: true })).toBe('Failed');
    expect(wordOf({ attempt: null, overdue: true })).toBe('Overdue');
    expect(wordOf({ ...FAILED, removedAt: DAY })).toBe('Removed');
  });

  it('says that it was by hand before what a lesson reported', () => {
    expect(wordOf({ ...FAILED, ...MARKED })).toBe('Done, by hand');
    expect(wordOf({ ...MARKED, removedAt: DAY })).toBe('Removed');
  });

  it('has a bar beside it only for someone part of the way', () => {
    const hasBar = (over?: Over) => isPartWay(toRow(aLearner(over)));
    expect(hasBar(at(0.34))).toBe(true);
    expect(hasBar({ ...at(0.34), overdue: true })).toBe(true);
    expect(hasBar(at(0))).toBe(false);
    expect(hasBar({ attempt: null })).toBe(false);
    expect(hasBar({ completedAt: DAY })).toBe(false);
    expect(hasBar({ removedAt: DAY })).toBe(false);
  });
});
