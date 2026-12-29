import { deleteCaptions, forwardCaptions } from '../../../../../_api/video-captions';
import { adminRoute } from '../../../../admin-route';

type Params = { videoId: string; language: string };

export const PUT = adminRoute<unknown, Params>(
  ({ params }, request) => forwardCaptions(request, params),
  { paths: true },
);

export const DELETE = adminRoute<unknown, Params>(
  ({ params }, request) => deleteCaptions(request, params),
  { paths: true },
);
