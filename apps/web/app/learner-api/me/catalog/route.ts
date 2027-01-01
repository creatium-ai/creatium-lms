import { fetchCatalog } from '../../../_api/course-catalog';
import { learnerRoute } from '../../learner-route';

// A page that was open before codes came does not ask for them, and could not read them.
export const GET = learnerRoute((_input, request) => {
  const { searchParams } = new URL(request.url);
  return fetchCatalog(searchParams.get('cursor') ?? undefined, searchParams.has('codes'));
});
