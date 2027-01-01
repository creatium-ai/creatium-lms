import { searchElsewhere } from '../../../_api/found-elsewhere';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute((_input, request) =>
  searchElsewhere(new URL(request.url).searchParams),
);
