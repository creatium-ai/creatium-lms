import 'server-only';
import { CourseSurvey, SurveyTexts, type SaveSurveyBody } from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const TEXTS_AT_ONCE = '20';

const surveyOf = (courseId: string): string => `/courses/${encodeURIComponent(courseId)}/survey`;

/** What a course asks after it is finished, and what came of it so far. */
export const fetchCourseSurvey = (
  courseId: string,
  session?: ApiSession,
): Promise<ApiResult<CourseSurvey>> =>
  callAdminApi({ path: surveyOf(courseId), shape: CourseSurvey }, session);

/** Saves the choices and the questions as a whole. */
export const saveCourseSurvey = (
  courseId: string,
  body: SaveSurveyBody,
  session?: ApiSession,
): Promise<ApiResult<CourseSurvey>> =>
  callAdminApi({ method: 'PUT', path: surveyOf(courseId), body, shape: CourseSurvey }, session);

/** One page of what people wrote for one question, in no order. */
export function fetchSurveyTexts(
  { courseId, questionId, cursor }: { courseId: string; questionId: string; cursor?: string },
  session?: ApiSession,
): Promise<ApiResult<SurveyTexts>> {
  const query = new URLSearchParams({ limit: TEXTS_AT_ONCE });
  if (cursor !== undefined) {
    query.set('cursor', cursor);
  }
  const path = `${surveyOf(courseId)}/questions/${encodeURIComponent(questionId)}/texts?${query}`;
  return callAdminApi({ path, shape: SurveyTexts }, session);
}
