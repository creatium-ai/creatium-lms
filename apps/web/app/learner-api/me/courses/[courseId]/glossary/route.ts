import { suggestMyTerm } from '../../../../../_api/course-glossary';
import { learnerRoute } from '../../../../learner-route';

export const POST = learnerRoute<unknown, { courseId: string }>(
  ({ params, body }) => suggestMyTerm(params.courseId, body),
  { body: true, paths: true },
);
