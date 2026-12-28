import { draftLessonPage, pageDraftStatus } from '../../_api/lesson-pages';
import { adminRoute } from '../admin-route';

export const GET = adminRoute(pageDraftStatus);
export const POST = adminRoute(({ body }) => draftLessonPage(body), { body: true });
