import { readPreviewCaptions } from '../../../../../../../../_api/course-preview';
import { learnerCaptions } from '../../../../../../../learner-route';

export const GET = learnerCaptions<{ courseId: string; itemId: string; language: string }>(
  readPreviewCaptions,
);
