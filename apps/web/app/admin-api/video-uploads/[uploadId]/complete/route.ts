import { completeVideoUpload } from '../../../../_api/video-uploads';
import { adminRoute } from '../../../admin-route';

export const POST = adminRoute<unknown, { uploadId: string }>(
  ({ params }, request) =>
    completeVideoUpload(params.uploadId, Object.fromEntries(new URL(request.url).searchParams)),
  { paths: true },
);
