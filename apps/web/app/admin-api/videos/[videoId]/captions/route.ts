import { listCaptions } from '../../../../_api/video-captions';
import { adminRoute } from '../../../admin-route';

/** The captions a video has now, for after a change whose answer was lost. */
export const GET = adminRoute<unknown, { videoId: string }>(({ params }) =>
  listCaptions(params.videoId),
);
