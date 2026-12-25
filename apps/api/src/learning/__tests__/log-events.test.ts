import { type LearningEvent } from '@open-lms/db';
import { describe, expect, it, vi } from 'vitest';
import { logFinished, logLearned } from '../log-events.js';

const IDS = { organisationId: 'o', userId: 'u', courseId: 'c', attemptId: 'a' };
const EVENTS: LearningEvent[] = [
  { type: 'attempt_started', ...IDS, itemId: 'i' },
  { type: 'video_replaced', ...IDS },
  { type: 'lesson_completed', ...IDS, itemId: 'i' },
  { type: 'course_completed', ...IDS },
];

describe('the lines about learning', () => {
  it('are one for each event, with ids only', () => {
    const log = vi.fn();
    logLearned(log, EVENTS);
    expect(log.mock.calls).toEqual([
      [{ level: 'info', msg: 'attempt started', ...IDS, itemId: 'i' }],
      [{ level: 'info', msg: 'attempt moved to another video', ...IDS }],
      [{ level: 'info', msg: 'lesson completed', ...IDS, itemId: 'i' }],
      [{ level: 'info', msg: 'course completed', ...IDS }],
    ]);
  });

  it('are none when nothing happened for the first time', () => {
    const log = vi.fn();
    logLearned(log, undefined);
    logFinished(log, 'o', 'c', undefined);
    logFinished(log, 'o', 'c', 0);
    expect(log).not.toHaveBeenCalled();
  });

  it('are one for everyone a change of the lessons finished', () => {
    const log = vi.fn();
    logFinished(log, 'o', 'c', 3);
    expect(log.mock.calls).toEqual([
      [
        {
          level: 'info',
          msg: 'course completed for people',
          organisationId: 'o',
          courseId: 'c',
          people: 3,
        },
      ],
    ]);
  });

  it('never fail what they tell of', () => {
    const broken = vi.fn(() => {
      throw new Error('the disk is full');
    });
    expect(() => {
      logLearned(broken, EVENTS);
      logFinished(broken, 'o', 'c', 3);
    }).not.toThrow();
    expect(broken).toHaveBeenCalledTimes(EVENTS.length + 1);
  });
});
