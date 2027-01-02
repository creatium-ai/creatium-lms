import { closeBadgePage, openBadgePage } from '../../../../../_api/badges';
import { learnerRoute } from '../../../../learner-route';

interface Params {
  badgeId: string;
}

export const POST = learnerRoute<unknown, Params>(({ params }) => openBadgePage(params.badgeId));

export const DELETE = learnerRoute<unknown, Params>(({ params }) => closeBadgePage(params.badgeId));
