import { myNotifications } from '../../../_api/notifications';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute((_input, request) =>
  myNotifications(new URL(request.url).searchParams.get('cursor') ?? undefined),
);
