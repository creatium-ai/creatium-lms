import { websiteBrand } from '../../_api/website-suggestions';
import { adminRoute } from '../admin-route';

export const POST = adminRoute(({ body }) => websiteBrand(body), { body: true });
