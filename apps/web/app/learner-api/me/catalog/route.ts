import { fetchCatalog } from '../../../_api/course-catalog';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute((_input, request) =>
  fetchCatalog(new URL(request.url).searchParams.get('cursor') ?? undefined),
);
