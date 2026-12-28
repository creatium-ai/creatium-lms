import { describe, expect, it } from 'vitest';
import { LearnerProgress, MyCourse, MyProgress } from '../attempt.js';
import { MarkCompleteBody, MAX_MARK_REASON, UndoCompletionBody } from '../completion-mark.js';

const REASON = 'Attended the class on site';
const takes = (body: unknown) => MarkCompleteBody.safeParse(body).success;

describe('MarkCompleteBody', () => {
  it('takes a day and a reason, without the space around it', () => {
    expect(MarkCompleteBody.parse({ day: '2026-12-01', reason: `  ${REASON} ` })).toEqual({
      day: '2026-12-01',
      reason: REASON,
    });
  });

  it.each([
    ['no reason', { day: '2026-12-01' }],
    ['an empty reason', { day: '2026-12-01', reason: '   ' }],
    ['a reason that is too long', { day: '2026-12-01', reason: 'a'.repeat(MAX_MARK_REASON + 1) }],
    ['a reason on two lines', { day: '2026-12-01', reason: 'one\ntwo' }],
    ['a reason with half an emoji', { day: '2026-12-01', reason: 'bad \ud83d end' }],
    ['the other half of it', { day: '2026-12-01', reason: 'bad \udc4d end' }],
    ['no day', { reason: REASON }],
    ['a day that does not exist', { day: '2026-02-30', reason: REASON }],
    ['a time in place of a day', { day: '2026-12-01T10:00:00Z', reason: REASON }],
    ['a day of a year mistyped', { day: '0026-12-01', reason: REASON }],
    ['a score', { day: '2026-12-01', reason: REASON, score: 1 }],
  ])('refuses %s', (_what, body) => {
    expect(takes(body)).toBe(false);
  });

  it('takes a reason with a whole emoji', () => {
    expect(takes({ day: '2026-12-01', reason: 'Attended \u{1f44d}' })).toBe(true);
  });

  it('takes the longest reason', () => {
    expect(takes({ day: '2000-01-01', reason: 'a'.repeat(MAX_MARK_REASON) })).toBe(true);
  });
});

describe('the mark the sender saw', () => {
  const SEEN = { day: '2026-12-01', reason: REASON };

  it.each([
    ['a mark', SEEN],
    ['none', null],
  ])('can be %s for a new mark, or be left out', (_what, was) => {
    const mark = { day: '2026-12-03', reason: 'Signed the list' };
    expect(MarkCompleteBody.parse({ ...mark, was })).toEqual({ ...mark, was });
    expect(MarkCompleteBody.parse(mark)).toEqual(mark);
  });

  it('is a mark where one is undone, or left out', () => {
    expect(UndoCompletionBody.parse({ was: SEEN })).toEqual({ was: SEEN });
    expect(UndoCompletionBody.parse({})).toEqual({});
    expect(UndoCompletionBody.safeParse({ was: null }).success).toBe(false);
  });

  it('is the day and the reason, and nothing else', () => {
    for (const was of [{ day: SEEN.day }, { reason: REASON }, { ...SEEN, byName: 'Robin' }]) {
      expect(takes({ ...SEEN, was })).toBe(false);
      expect(UndoCompletionBody.safeParse({ was }).success).toBe(false);
    }
  });
});

const ID = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const AT = '2026-12-01T10:00:00.000Z';
const DAY = '2026-12-01';
const mark = { byName: 'A trainer', reason: REASON, day: DAY };

describe('a mark in the answers', () => {
  it('says who, why and for which day to a progress reader', () => {
    const item = LearnerProgress.parse({
      enrolmentId: ID,
      userId: ID,
      displayName: null,
      email: null,
      enrolledAt: AT,
      removedAt: null,
      completedAt: AT,
      dueAt: null,
      overdue: false,
      byHand: true,
      ownDueAt: null,
      completionMark: mark,
      attempt: null,
      scores: [],
    });
    expect(item.completionMark).toEqual(mark);
  });

  it('keeps who and why from the learner, who hears only that it was by hand, and the day', () => {
    const course = {
      id: ID,
      title: 'Safety',
      description: null,
      objectives: [],
      coverPhoto: null,
      coverVersion: null,
      kind: null,
      durationSeconds: null,
      linkHost: null,
      completion: null,
    };
    const own = {
      state: 'completed',
      completedAt: AT,
      completedByHand: true,
      completedDay: DAY,
      completionMark: mark,
      attempt: null,
    };
    const mine = MyCourse.parse({
      ...own,
      enrolmentId: ID,
      enrolledAt: AT,
      dueAt: null,
      available: true,
      course,
    });
    const progress = MyProgress.parse({ ...own, courseId: ID });
    for (const answer of [mine, progress]) {
      expect(answer).toMatchObject({ completedByHand: true, completedDay: DAY });
      expect(JSON.stringify(answer)).not.toContain(REASON);
      expect(JSON.stringify(answer)).not.toContain(mark.byName);
    }
  });
});
