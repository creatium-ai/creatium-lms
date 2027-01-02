import type { AttemptProgress } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { toRow } from '../model';

const attempt = aLearner().attempt as AttemptProgress;
const DONE = '2026-11-05T09:00:00.000Z';

describe('a learner in the report', () => {
  it('says how far someone in progress is', () => {
    expect(toRow(aLearner())).toMatchObject({
      name: 'Grace Mbeki',
      status: 'in_progress',
      progress: '34% done',
      watched: '10 min',
      lastActiveAt: attempt.lastActivityAt,
      enrolledAt: aLearner().enrolledAt,
      removed: false,
    });
  });

  it('says someone who never opened it has not started', () => {
    expect(toRow(aLearner({ attempt: null }))).toMatchObject({
      status: 'not_started',
      progress: 'Not started',
      share: 0,
      watched: null,
      lastActiveAt: null,
    });
  });

  it('says when it was completed, with a full bar even for a share under 100%', () => {
    const learner = aLearner({ completedAt: DONE, attempt: { ...attempt, progress: 0.9 } });
    expect(toRow(learner)).toMatchObject({
      status: 'completed',
      progress: 'Completed',
      completedAt: DONE,
      share: 1,
    });
  });

  it('never rounds up to 100% before it is completed', () => {
    const at = (progress: number) =>
      toRow(aLearner({ attempt: { ...attempt, progress } })).progress;
    expect(at(0.999)).toBe('99% done');
    expect(at(0.29)).toBe('29% done');
    expect(at(0.01)).toBe('1% done');
  });

  it('leaves room in the bar until it is completed', () => {
    expect(toRow(aLearner({ attempt: { ...attempt, progress: 1 } })).share).toBe(0.99);
  });

  it('says a link was started, as it tells no share until it is completed', () => {
    const opened = { ...attempt, progress: 0, timeSpentSeconds: 0 };
    expect(toRow(aLearner({ attempt: opened }))).toMatchObject({
      status: 'in_progress',
      progress: 'Started',
      watched: null,
    });
  });

  it('knows someone who completed it before attempts were recorded', () => {
    expect(toRow(aLearner({ attempt: null, completedAt: DONE }))).toMatchObject({
      status: 'completed',
      progress: 'Completed',
      completedAt: DONE,
      share: 1,
      lastActiveAt: DONE,
    });
  });

  it('shows the marked day and keeps a real visit as the last activity', () => {
    const day = '2027-01-11';
    const completionMark = { day, byName: null, reason: 'Seen in class' };
    const marked = { completedAt: '2027-01-10T22:00:00.000Z', completionMark };
    expect(toRow(aLearner({ ...marked, attempt: null }))).toMatchObject({
      completedAt: day,
      lastActiveAt: null,
      progress: 'Completed by hand',
    });
    expect(toRow(aLearner(marked)).lastActiveAt).toBe(attempt.lastActivityAt);
  });

  it('says when it is due, and offers only a date of their own to change', () => {
    const [own, dueAt] = ['2027-02-20T23:59:59.000Z', '2027-01-12T23:59:59.000Z'];
    expect(toRow(aLearner())).toMatchObject({ due: null, own: { due: { kind: 'none' } } });
    const row = toRow(aLearner({ ownDueAt: own, dueAt, overdue: true }));
    expect(row).toMatchObject({
      due: '12 Jan 2027',
      overdue: true,
      own: {
        due: { kind: 'fixed', at: own },
        note: 'Another assignment makes this due on 12 Jan 2027. The earliest date counts.',
      },
    });
    expect(toRow(aLearner({ byHand: false, dueAt })).own).toBeUndefined();
    expect(toRow(aLearner({ removedAt: DONE })).own).toBeUndefined();
  });

  it('keeps what a removed person did', () => {
    expect(toRow(aLearner({ removedAt: DONE }))).toMatchObject({
      removed: true,
      progress: '34% done',
    });
  });

  it('shows the email of a person without a name, so two of them can be told apart', () => {
    const nameless = { displayName: null, email: 'ben.carter@example.org' };
    expect(toRow(aLearner(nameless)).name).toBe('ben.carter@example.org');
    expect(toRow(aLearner({ displayName: null })).name).toBe('Name not given');
  });
});

describe('when access ends, in the report', () => {
  const ends = (endsAt: string | null | undefined) => toRow(aLearner({ endsAt })).end;

  it('says whether the day is still to come', () => {
    const ahead = '2999-01-14T23:59:59.000Z';
    const past = '2020-01-14T23:59:59.000Z';
    expect(ends(ahead)).toEqual({ at: ahead, ended: false });
    expect(ends(past)).toEqual({ at: past, ended: true });
    expect(ends(null)).toEqual({ at: null, ended: false });
  });

  it('is not asked about a removed person, or of a server without it', () => {
    expect(ends(undefined)).toBeUndefined();
    const removed = aLearner({ endsAt: null, removedAt: '2026-11-04T00:00:00.000Z' });
    expect(toRow(removed).end).toBeUndefined();
  });
});
