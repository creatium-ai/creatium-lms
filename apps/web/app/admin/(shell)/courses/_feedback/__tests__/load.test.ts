// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { answered, aSurvey, WORDS } from '../../../../../../test/survey';
import { fetchCourseSurvey, fetchSurveyTexts } from '../../../../../_api/course-survey';
import { loadCourseView } from '../../_course/load';
import { loadFeedback, loadFeedbackPage } from '../load';

vi.mock('../../../../../_api/course-survey', () => ({
  fetchCourseSurvey: vi.fn(),
  fetchSurveyTexts: vi.fn(),
}));
vi.mock('../../_course/load', () => ({ loadCourseView: vi.fn() }));

const PAGE = { items: [{ text: 'More practice.' }], nextCursor: null };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course: aCourse() });
  vi.mocked(fetchCourseSurvey).mockResolvedValue({ ok: true, data: answered() });
  vi.mocked(fetchSurveyTexts).mockResolvedValue({ ok: true, data: PAGE });
});

describe('the page with the questions', () => {
  it('has the first page of what was written, for the questions people wrote to', async () => {
    const view = await loadFeedbackPage(COURSE_ID);
    expect(view).toMatchObject({ kind: 'page', texts: { [WORDS.id]: PAGE } });
    expect(fetchSurveyTexts).toHaveBeenCalledTimes(1);
    vi.mocked(fetchCourseSurvey).mockResolvedValue({ ok: true, data: aSurvey() });
    expect(await loadFeedbackPage(COURSE_ID)).toMatchObject({ kind: 'page', texts: {} });
    expect(fetchSurveyTexts).toHaveBeenCalledTimes(1);
  });

  it('is there even when what was written cannot be read', async () => {
    vi.mocked(fetchSurveyTexts).mockResolvedValue({ ok: false, kind: 'error', requestId: null });
    const view = await loadFeedbackPage(COURSE_ID);
    expect(view).toMatchObject({ kind: 'page', texts: { [WORDS.id]: null } });
  });

  it('is missing with its course', async () => {
    vi.mocked(loadCourseView).mockResolvedValue({ kind: 'missing' });
    expect(await loadFeedbackPage('nope')).toEqual({ kind: 'missing' });
    expect(fetchCourseSurvey).not.toHaveBeenCalled();
  });
});

describe('the card on the course page', () => {
  it('tells a course that is gone from one that cannot be read', async () => {
    vi.mocked(fetchCourseSurvey).mockResolvedValueOnce({ ok: false, kind: 'not_found' });
    expect(await loadFeedback(COURSE_ID)).toEqual({ kind: 'missing' });
    vi.mocked(fetchCourseSurvey).mockResolvedValueOnce({
      ok: false,
      kind: 'error',
      requestId: null,
    });
    expect(await loadFeedback(COURSE_ID)).toMatchObject({ kind: 'problem' });
  });
});
