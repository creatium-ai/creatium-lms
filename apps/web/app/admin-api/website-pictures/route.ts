import { websitePictures } from '../../_api/website-suggestions';
import { adminRoute } from '../admin-route';

export const POST = adminRoute(({ body }) => websitePictures(body), { body: true });
