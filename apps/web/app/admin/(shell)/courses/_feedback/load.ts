import 'server-only';
import type { CourseSurvey, SurveyTexts } from '@open-lms/contracts';
import { fetchCourseSurvey, fetchSurveyTexts } from '../../../../_api/course-survey';
import { problemOf, type ListProblem } from '../../../_list/problem';
import { loadCourseView } from '../_course/load';

/** The first page of what was written, by question. Null for one that could not be read. */
export type FirstTexts = Readonly<Record<string, SurveyTexts | null>>;

export type FeedbackView =
  | { kind: 'survey'; survey: CourseSurvey }
  | { kind: 'missing' }
  | { kind: 'problem'; problem: ListProblem };

export interface FeedbackPage {
  course: { id: string; title: string };
  survey: CourseSurvey;
  texts: FirstTexts;
}
export type FeedbackPageView =
  ({ kind: 'page' } & FeedbackPage) | Exclude<FeedbackView, { kind: 'survey' }>;

/** For the course's own page. */
export async function loadFeedback(courseId: string): Promise<FeedbackView> {
  const found = await fetchCourseSurvey(courseId);
  if (found.ok) {
    return { kind: 'survey', survey: found.data };
  }
  return found.kind === 'not_found'
    ? { kind: 'missing' }
    : { kind: 'problem', problem: problemOf(found) };
}

async function textsOf(courseId: string, { questions, results }: CourseSurvey) {
  const written = questions.filter(
    ({ id, kind }) =>
      kind === 'text' && results.some((one) => one.questionId === id && one.answered > 0),
  );
  const pages = await Promise.all(
    written.map(async ({ id }) => {
      const page = await fetchSurveyTexts({ courseId, questionId: id });
      return [id, page.ok ? page.data : null] as const;
    }),
  );
  return Object.fromEntries(pages);
}

/** For the page with the questions: the course at this address, what it asks and what was said. */
export async function loadFeedbackPage(rawId: unknown): Promise<FeedbackPageView> {
  const view = await loadCourseView(rawId);
  if (view.kind !== 'course') {
    return view;
  }
  const { id, title } = view.course;
  const found = await loadFeedback(id);
  return found.kind === 'survey'
    ? {
        kind: 'page',
        course: { id, title },
        survey: found.survey,
        texts: await textsOf(id, found.survey),
      }
    : found;
}
