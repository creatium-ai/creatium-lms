import { readBadgePicture } from '../../../../_api/badges';
import { learnerPicture } from '../../../learner-route';

/** A picture of a badge of the company, by its version. */
export const GET = learnerPicture<{ version: string }>(({ version }) => readBadgePicture(version));
