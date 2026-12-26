import { searchMyLessons } from '../../../_api/lesson-search';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute((_input, request) =>
  searchMyLessons(new URL(request.url).searchParams),
);
