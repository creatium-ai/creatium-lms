import { readConversation } from '../../../../_api/messages';
import { learnerRoute } from '../../../learner-route';

export const GET = learnerRoute<unknown, { id: string }>(({ params }, request) =>
  readConversation(params.id, new URL(request.url).searchParams.get('cursor') ?? undefined),
);
