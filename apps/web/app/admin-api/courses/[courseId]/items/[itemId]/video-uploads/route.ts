import { startVideoUpload } from '../../../../../../_api/video-uploads';
import { adminRoute } from '../../../../../admin-route';

/** Starts an upload that takes the place of the video this lesson has. */
export const POST = adminRoute<unknown, { courseId: string; itemId: string }>(
  ({ params, body }) => startVideoUpload(params, body),
  { body: true },
);
