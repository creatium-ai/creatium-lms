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
const MARK = { day: '2026-12-01', reason: 'Attended the class' };
const AT = '2026-12-01T10:00:00.000Z';

beforeEach(() => vi.clearAllMocks());

describe('marking a learner as complete', () => {
  it('sends the day and the reason, and says when it is completed', async () => {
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

  it('asks nothing of the API with input that is none', async () => {
    expect(await markLearner(COURSE_ID, null, MARK)).toMatchObject({ kind: 'failed' });
    expect(await markLearner(COURSE_ID, LEARNER_ID, { day: 'soon' })).toMatchObject({
      kind: 'failed',
    });
    expect(markCompleted).not.toHaveBeenCalled();
  });
});

describe('taking a mark back', () => {
  it('says when the person completed the course themselves, if they did', async () => {
    vi.mocked(takeBackMark).mockResolvedValue({
      ok: true,
      data: anEnrolment({ completedAt: null }),
    });
    expect(await unmarkLearner(COURSE_ID, LEARNER_ID)).toEqual({ kind: 'done', completedAt: null });
    expect(takeBackMark).toHaveBeenCalledWith(WHO);
    vi.mocked(takeBackMark).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await unmarkLearner(COURSE_ID, LEARNER_ID)).toEqual({ kind: 'gone' });
    expect(await unmarkLearner('x', LEARNER_ID)).toMatchObject({ kind: 'failed' });
  });
});
