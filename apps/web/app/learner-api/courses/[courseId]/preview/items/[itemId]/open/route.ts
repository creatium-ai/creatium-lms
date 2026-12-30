import { openPreviewItem } from '../../../../../../../_api/course-preview';
import { learnerRoute } from '../../../../../../learner-route';

export const POST = learnerRoute<unknown, { courseId: string; itemId: string }>(({ params }) =>
  openPreviewItem(params),
);
