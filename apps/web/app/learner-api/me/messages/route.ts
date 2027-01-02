import { myConversations } from '../../../_api/messages';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute((_input, request) =>
  myConversations(new URL(request.url).searchParams.get('cursor') ?? undefined),
);
