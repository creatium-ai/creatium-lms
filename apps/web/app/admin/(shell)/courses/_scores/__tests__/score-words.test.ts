import type { ReportedScore } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { aScore } from '../../../../../../test/scores';
import { scoreNote, scoreText, toScores } from '../score-words';

const LESSON = { id: '77777777-7777-4777-8777-777777777701', title: 'Pricing quiz' };
const words = (over: Partial<ReportedScore>) => toScores([aScore(over)]).map(scoreText);

describe('a score in words', () => {
  it.each<[string, Partial<ReportedScore>, string]>([
    ['a share is a whole percent', { scaled: 0.85 }, '85%'],
    ['rounded down', { scaled: 0.849 }, '84%'],
    ['never up to all of it', { scaled: 0.9999 }, '99%'],
    ['without the slips of a computer’s fractions', { scaled: 0.29 }, '29%'],
    ['all of it', { scaled: 1 }, '100%'],
    ['nothing of it', { scaled: 0 }, '0%'],
    ['below nothing', { scaled: -0.25 }, '-25%'],
    ['rounded down there too', { scaled: -0.255 }, '-26%'],
    ['above all of it', { scaled: 1.15 }, '115%'],
    ['a share counts before the points', { scaled: 0.85, raw: 17 }, '85%'],
    ['points alone do not say out of how many', { raw: 17 }, '17 points'],
    ['one point', { raw: 1 }, '1 point'],
    ['no points', { raw: 0 }, '0 points'],
    ['points below nothing', { raw: -3 }, '-3 points'],
    ['part of a point', { raw: 7.5 }, '7.5 points'],
    ['many points', { raw: 12_500 }, '12,500 points'],
    ['a verdict beside the score', { scaled: 0.85, verdict: 'passed' }, '85%, passed'],
    ['a verdict beside points', { raw: 4, verdict: 'failed' }, '4 points, failed'],
    ['a verdict alone', { verdict: 'passed' }, 'Passed'],
    ['the other verdict alone', { verdict: 'failed' }, 'Failed'],
    ['one that a trainer set', { scaled: 0.85, corrected: true }, '85%, corrected'],
    ['not final', { scaled: 0.4, final: false }, '40% so far'],
    ['points that are not final', { raw: 17, final: false }, '17 points so far'],
    ['a verdict that is not final', { verdict: 'failed', final: false }, 'Failed so far'],
    ['both, not final', { scaled: 0.85, verdict: 'passed', final: false }, '85%, passed so far'],
  ])('%s', (_name, score, said) => {
    expect(words(score)).toEqual([said]);
  });

  it('says nothing of a score that says nothing', () => {
    expect(toScores([aScore({})])).toEqual([]);
  });

  it('names what it is in the middle of a line', () => {
    const [score] = toScores([aScore({ scaled: 0.85, verdict: 'failed' })]);
    expect(score && scoreNote(score)).toBe('Score: 85%, failed');
  });

  it('names the lesson there, where the course is made of lessons', () => {
    const [score] = toScores([aScore({ item: LESSON, raw: 17, final: false })]);
    expect(score && scoreNote(score)).toBe('Score in Pricing quiz: 17 points so far');
  });

  it('keeps the order and the names of the lessons', () => {
    const second = { ...LESSON, id: '77777777-7777-4777-8777-777777777702', title: 'Final test' };
    const lines = toScores([aScore({ item: LESSON, scaled: 1 }), aScore({ item: second, raw: 3 })]);
    expect(lines.map(({ lesson }) => lesson)).toEqual(['Pricing quiz', 'Final test']);
    expect(new Set(lines.map(({ key }) => key)).size).toBe(2);
  });
});
