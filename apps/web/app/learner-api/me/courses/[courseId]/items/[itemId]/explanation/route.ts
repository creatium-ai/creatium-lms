import type { ItemParams } from '@open-lms/contracts';
import { explainMyItemPage } from '../../../../../../../_api/lesson-pages';
import { learnerRoute } from '../../../../../../learner-route';

export const POST = learnerRoute<unknown, ItemParams>(({ params }) => explainMyItemPage(params));
