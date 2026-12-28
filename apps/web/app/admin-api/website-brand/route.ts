import { websiteBrand } from '../../_api/website-suggestions';
import { adminRoute } from '../admin-route';

export const POST = adminRoute(({ body }, request) => websiteBrand(body, request.signal), {
  body: true,
});
