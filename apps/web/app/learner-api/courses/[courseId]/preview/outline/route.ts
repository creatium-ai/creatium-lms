import { readPreviewOutline } from '../../../../../_api/course-preview';
import { learnerRoute } from '../../../../learner-route';

export const GET = learnerRoute<unknown, { courseId: string }>(({ params }) =>
  readPreviewOutline(params),
);
