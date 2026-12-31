import { answerMySurvey, readMySurvey } from '../../../../../_api/my-survey';
import { learnerRoute } from '../../../../learner-route';

export const GET = learnerRoute<unknown, { courseId: string }>(({ params }) =>
  readMySurvey(params.courseId),
);

export const POST = learnerRoute<unknown, { courseId: string }>(
  ({ params, body }) => answerMySurvey(params.courseId, body),
  { body: true },
);
