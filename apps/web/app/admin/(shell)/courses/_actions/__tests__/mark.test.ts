// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { anEnrolment, COURSE_ID, LEARNER_ID } from '../../../../../../test/courses';
import { markCompleted, takeBackMark } from '../../../../../_api/completion-mark';
import { markLearner, unmarkLearner } from '../mark';

vi.mock('../../../../../_api/completion-mark', () => ({
  markCompleted: vi.fn(),
  takeBackMark: vi.fn(),
}));

const WHO = { courseId: COURSE_ID, userId: LEARNER_ID };
const SEEN = { day: '2026-12-01', reason: 'Attended the class' };
const MARK = { ...SEEN, was: null };
const MOVED = { ok: false, kind: 'conflict', paths: ['body.was'] } as const;
const AT = '2026-12-01T10:00:00.000Z';

beforeEach(() => vi.clearAllMocks());

describe('marking a learner as complete', () => {
  it('sends the day, the reason and the mark that was seen, and says when it is completed', async () => {
    vi.mocked(markCompleted).mockResolvedValue({
      ok: true,
      data: anEnrolment({ completedAt: AT }),
    });
    expect(await markLearner(COURSE_ID, LEARNER_ID, MARK)).toEqual({
      kind: 'done',
      completedAt: AT,
    });
    expect(markCompleted).toHaveBeenCalledWith(WHO, MARK);
  });

  it('tells a day still to come from every other refusal', async () => {
    const refuse = (paths: string[]) => ({ ok: false, kind: 'invalid', paths }) as never;
    vi.mocked(markCompleted).mockResolvedValueOnce(refuse(['body.day']));
    expect(await markLearner(COURSE_ID, LEARNER_ID, MARK)).toEqual({ kind: 'to_come' });
    vi.mocked(markCompleted).mockResolvedValueOnce(refuse(['body.reason']));
    expect(await markLearner(COURSE_ID, LEARNER_ID, MARK)).toMatchObject({ kind: 'failed' });
    vi.mocked(markCompleted).mockResolvedValueOnce({ ok: false, kind: 'conflict' });
    expect(await markLearner(COURSE_ID, LEARNER_ID, MARK)).toEqual({ kind: 'conflict' });
  });

  it('tells a mark that was changed meanwhile from a course they completed', async () => {
    vi.mocked(markCompleted).mockResolvedValue(MOVED as never);
    expect(await markLearner(COURSE_ID, LEARNER_ID, MARK)).toEqual({ kind: 'moved' });
  });

  it('asks nothing of the API with input that is none', async () => {
    expect(await markLearner(COURSE_ID, null, MARK)).toMatchObject({ kind: 'failed' });
    for (const mark of [{ ...MARK, day: 'soon' }, SEEN]) {
      expect(await markLearner(COURSE_ID, LEARNER_ID, mark)).toMatchObject({ kind: 'failed' });
    }
    expect(markCompleted).not.toHaveBeenCalled();
  });
});

describe('taking a mark back', () => {
  it('says when the person completed the course themselves, if they did', async () => {
    vi.mocked(takeBackMark).mockResolvedValue({
      ok: true,
      data: anEnrolment({ completedAt: null }),
    });
    const undo = () => unmarkLearner(COURSE_ID, LEARNER_ID, SEEN);
    expect(await undo()).toEqual({ kind: 'done', completedAt: null });
    expect(takeBackMark).toHaveBeenCalledWith(WHO, SEEN);
    vi.mocked(takeBackMark).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await undo()).toEqual({ kind: 'gone' });
    vi.mocked(takeBackMark).mockResolvedValue(MOVED as never);
    expect(await undo()).toEqual({ kind: 'moved' });
  });

  it('asks nothing of the API without the mark that was seen', async () => {
    expect(await unmarkLearner('x', LEARNER_ID, SEEN)).toMatchObject({ kind: 'failed' });
    expect(await unmarkLearner(COURSE_ID, LEARNER_ID, undefined)).toMatchObject({ kind: 'failed' });
    expect(takeBackMark).not.toHaveBeenCalled();
  });
});
