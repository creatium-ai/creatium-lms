import { previewItemPath, previewPath } from '../../../../../../../(learner)/_preview/paths';
import { openPreviewItem } from '../../../../../../../_api/course-preview';
import { learnerRedirect } from '../../../../../../learner-route';
import { openAddress } from '../../../../../../open-address';

const PLACES = { coursePath: previewPath, itemPath: previewItemPath };

export const POST = learnerRedirect<{ courseId: string; itemId: string }>(async (params) =>
  openAddress(params.courseId, await openPreviewItem(params), params.itemId, PLACES),
);
