import { readPublicBadgeLogo } from '../../../../_api/public-badge';
import { learnerPicture } from '../../../learner-route';

/** The logo on the public page of a badge. Whoever has the address of the page may see it. */
export const GET = learnerPicture<{ key: string }>(({ key }) => readPublicBadgeLogo(key));
