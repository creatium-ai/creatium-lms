import { startVideoUpload } from '../../../../../../_api/video-uploads';
import { adminRoute } from '../../../../../admin-route';

/** Starts an upload that becomes a new lesson of this module. */
export const POST = adminRoute<unknown, { courseId: string; moduleId: string }>(
  ({ params, body }) => startVideoUpload(params, body),
  { body: true },
);
