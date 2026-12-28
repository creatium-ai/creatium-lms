import { websitePictures } from '../../_api/website-suggestions';
import { adminRoute } from '../admin-route';

export const POST = adminRoute(({ body }, request) => websitePictures(body, request.signal), {
  body: true,
});
