import type { ItemParams } from '@open-lms/contracts';
import { readMyItemPage } from '../../../../../../../_api/lesson-pages';
import { learnerRoute } from '../../../../../../learner-route';

export const GET = learnerRoute<unknown, ItemParams>(({ params }) => readMyItemPage(params));
