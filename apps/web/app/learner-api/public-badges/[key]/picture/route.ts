import { readPublicBadgePicture } from '../../../../_api/public-badge';
import { learnerPicture } from '../../../learner-route';

/** The badge's own picture on its public page. Whoever has the address of the page may see it. */
export const GET = learnerPicture<{ key: string }>(({ key }) => readPublicBadgePicture(key));
