import type { ItemPictureParams } from '@open-lms/contracts';
import { readMyLessonPicture } from '../../../../../../../../_api/lesson-pages';
import { learnerPicture } from '../../../../../../../learner-route';

export const GET = learnerPicture<ItemPictureParams>((at) => readMyLessonPicture(at));
