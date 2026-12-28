import { readPreviewPage } from '../../../../../../../_api/course-preview';
import { learnerRoute } from '../../../../../../learner-route';

export const GET = learnerRoute<unknown, { courseId: string; itemId: string }>(({ params }) =>
  readPreviewPage(params),
);
