// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { aSurvey, STARS, WORDS } from '../../../../../../test/survey';
import {
  fetchCourseSurvey,
  fetchSurveyTexts,
  saveCourseSurvey,
} from '../../../../../_api/course-survey';
import { readMoreTexts, saveFeedback } from '../change';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/course-survey', () => ({
  fetchSurveyTexts: vi.fn(),
  fetchCourseSurvey: vi.fn(),
  saveCourseSurvey: vi.fn(),
}));

const BODY = { enabled: true, withNames: false, questions: [STARS] };
const PAGE = { items: [{ text: 'More practice.' }], nextCursor: null };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(saveCourseSurvey).mockResolvedValue({ ok: true, data: aSurvey() });
  vi.mocked(fetchSurveyTexts).mockResolvedValue({ ok: true, data: PAGE });
});

describe('saving what a course asks', () => {
  it('sends it, and draws the course anew', async () => {
    const guarded = { ...BODY, was: { enabled: false, withNames: false, questions: [] } };
    expect(await saveFeedback(COURSE_ID, guarded)).toEqual({ ok: true, survey: aSurvey() });
    expect(saveCourseSurvey).toHaveBeenCalledWith(COURSE_ID, guarded);
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/courses/${COURSE_ID}`, 'layout');
  });

  it.each([
    ['no course', 'nope', BODY],
    ['no questions', COURSE_ID, { ...BODY, questions: [] }],
    ['nothing', COURSE_ID, null],
  ])('sends nothing for %s', async (_what, courseId, body) => {
    expect(await saveFeedback(courseId, body)).toMatchObject({ ok: false });
    expect(saveCourseSurvey).not.toHaveBeenCalled();
  });

  it('reads the current settings after a refused comparison', async () => {
    vi.mocked(saveCourseSurvey).mockResolvedValue({ ok: false, kind: 'conflict' });
    vi.mocked(fetchCourseSurvey).mockResolvedValue({
      ok: true,
      data: aSurvey({ withNames: true }),
    });
    const answer = await saveFeedback(COURSE_ID, BODY);
    expect(answer).toMatchObject({
      ok: false,
      reason: expect.stringContaining('not the ones you started from'),
      review: { withNames: true },
    });
    expect(fetchCourseSurvey).toHaveBeenCalledWith(COURSE_ID);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('more of what was written', () => {
  it('is the page after the cursor', async () => {
    const asked = { courseId: COURSE_ID, questionId: WORDS.id, cursor: 'next' };
    expect(await readMoreTexts(asked)).toEqual({ ok: true, page: PAGE });
    expect(fetchSurveyTexts).toHaveBeenCalledWith(asked);
    expect(await readMoreTexts({ courseId: COURSE_ID })).toEqual({ ok: false });
    expect(fetchSurveyTexts).toHaveBeenCalledTimes(1);
  });
});
