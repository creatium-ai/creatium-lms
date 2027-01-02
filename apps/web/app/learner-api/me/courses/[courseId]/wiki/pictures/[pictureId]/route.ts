import type { WikiPictureParams } from '@open-lms/contracts';
import { readMyWikiPicture } from '../../../../../../../_api/course-wiki';
import { learnerPicture } from '../../../../../../learner-route';

export const GET = learnerPicture<WikiPictureParams>((at) => readMyWikiPicture(at));
