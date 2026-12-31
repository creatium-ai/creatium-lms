import { skipMySurvey } from '../../../../../../_api/my-survey';
import { learnerRoute } from '../../../../../learner-route';

export const POST = learnerRoute<unknown, { courseId: string }>(({ params }) =>
  skipMySurvey(params.courseId),
);
