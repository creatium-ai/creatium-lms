// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID, LEARNER_ID } from '../../../../../../test/courses';
import { markLessonCompleted, takeBackLessonMark } from '../../../../../_api/lesson-mark';
import { markLesson, unmarkLesson } from '../lesson-mark';

vi.mock('../../../../../_api/lesson-mark', () => ({
  markLessonCompleted: vi.fn(),
  takeBackLessonMark: vi.fn(),
}));

const LESSON = {
  courseId: COURSE_ID,
  userId: LEARNER_ID,
  itemId: '44444444-4444-4444-8444-444444444401',
};
const MARK_ID = '55555555-5555-4555-8555-555555555501';
const done = (completed: boolean) =>
  ({ ok: true, data: { completed, courseCompletedAt: null } }) as const;

beforeEach(() => vi.resetAllMocks());

describe('marking one lesson as completed', () => {
  it('sends the reason without the spaces around it', async () => {
    vi.mocked(markLessonCompleted).mockResolvedValue(done(true));
    expect(await markLesson(LESSON, ' On site ')).toEqual({ kind: 'done', completed: true });
    expect(markLessonCompleted).toHaveBeenCalledWith(LESSON, { reason: 'On site' });
  });

  it('sends nothing without a reason, a lesson or the mark that was seen', async () => {
    expect(await markLesson(LESSON, '  ')).toMatchObject({ kind: 'failed' });
    expect(await markLesson({ ...LESSON, itemId: 'one' }, 'On site')).toMatchObject({
      kind: 'failed',
    });
    expect(await unmarkLesson(LESSON, undefined)).toMatchObject({ kind: 'failed' });
    expect(markLessonCompleted).not.toHaveBeenCalled();
    expect(takeBackLessonMark).not.toHaveBeenCalled();
  });

  it('says after an undo whether they finished it themselves', async () => {
    vi.mocked(takeBackLessonMark).mockResolvedValueOnce(done(true));
    expect(await unmarkLesson(LESSON, MARK_ID)).toEqual({ kind: 'done', completed: true });
    expect(takeBackLessonMark).toHaveBeenCalledWith(LESSON, { markId: MARK_ID });
    vi.mocked(takeBackLessonMark).mockResolvedValueOnce({ ok: false, kind: 'conflict' });
    expect(await unmarkLesson(LESSON, MARK_ID)).toEqual({ kind: 'conflict' });
  });
});
