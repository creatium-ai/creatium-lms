import { type LearningEvent } from '@open-lms/db';
import { describe, expect, it, vi } from 'vitest';
import { afterLearning, type GiveNext } from '../give.js';

const IDS = { organisationId: 'o', userId: 'u', courseId: 'c' };
const DONE: LearningEvent = { type: 'course_completed', ...IDS, attemptId: 'a' };
const LESSON: LearningEvent = { type: 'lesson_completed', ...IDS, itemId: 'i', attemptId: 'a' };
const gives = (given: number): GiveNext =>
  vi.fn(() => Promise.resolve({ status: 'applied', given }));

describe('what follows on learning that was saved', () => {
  it('is the next course for each course completed, with one line that has ids only', async () => {
    const [log, give] = [vi.fn(), gives(2)];

    await afterLearning(log, [LESSON, DONE], give);

    expect(give).toHaveBeenCalledExactlyOnceWith(IDS);
    expect(log.mock.calls).toEqual([
      [{ level: 'info', msg: 'lesson completed', ...IDS, itemId: 'i', attemptId: 'a' }],
      [{ level: 'info', msg: 'course completed', ...IDS, attemptId: 'a' }],
      [{ level: 'info', msg: 'next courses given', ...IDS, given: 2 }],
    ]);
  });

  it.each<[string, GiveNext]>([
    ['nothing was given', gives(0)],
    ['no rule waits for the course', () => Promise.resolve({ status: 'no_rule' })],
    ['the rules are busy, as the look follows', () => Promise.resolve({ status: 'busy' })],
  ])('writes no line of it when %s', async (_what, give) => {
    const log = vi.fn();
    await afterLearning(log, [DONE], give);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing when no course was completed', async () => {
    const give = gives(1);
    await afterLearning(vi.fn(), [LESSON], give);
    await afterLearning(vi.fn(), undefined, give);
    expect(give).not.toHaveBeenCalled();
  });

  it.each<[string, GiveNext]>([
    ['a promise that fails', () => Promise.reject(new Error('the database is away'))],
    [
      'a function that throws',
      () => {
        throw new Error('the database is away');
      },
    ],
  ])('never fails the completion: %s is a line with ids', async (_what, give) => {
    const log = vi.fn();

    await expect(afterLearning(log, [DONE, DONE], give)).resolves.toBeUndefined();

    const line = {
      level: 'error',
      msg: 'next courses not given, the next look tries again',
      ...IDS,
      error: 'the database is away',
    };
    expect(log.mock.calls.slice(2)).toEqual([[line], [line]]);
  });

  it('never fails when the line cannot be written either', async () => {
    const broken = vi.fn(() => {
      throw new Error('the disk is full');
    });
    const fails: GiveNext = () => Promise.reject(new Error('the database is away'));
    await expect(afterLearning(broken, [DONE], fails)).resolves.toBeUndefined();
    await expect(afterLearning(broken, [DONE], gives(1))).resolves.toBeUndefined();
  });
});
