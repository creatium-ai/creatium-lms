import { readLessonPage, saveLessonPage } from '../../../_api/lesson-pages';
import { adminRoute } from '../../admin-route';

interface Params {
  pageId: string;
}

export const GET = adminRoute(({ params }: { params: Params }) => readLessonPage(params.pageId));

/** Saves a page as it is written. */
export const PUT = adminRoute(
  ({ params, body }: { params: Params; body: unknown }) => saveLessonPage(params.pageId, body),
  { body: true },
);
