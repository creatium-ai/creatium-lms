import { AnswerSurveyBody, CourseParams, MySurvey } from '@open-lms/contracts';
import {
  type Database,
  findMySurvey,
  finishMySurvey,
  type SurveyDone,
  type SurveySent,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Principal } from '../auth/principal.js';
import { type Api } from '../http/route.js';
import { noSuchCourse } from './course-shapes.js';
import { REFUSED } from './learning-refusals.js';

const PATH = '/me/courses/:courseId/survey';
const NOTHING_TO_ASK: MySurvey = { survey: null };

const NOT_KEPT: Record<Exclude<SurveyDone, 'done'>, () => ApiError> = {
  not_found: noSuchCourse,
  not_enrolled: REFUSED.not_enrolled,
  closed: () => new ApiError('conflict', 'This course does not ask for feedback now'),
  changed: () => new ApiError('conflict', 'The questions changed just now. Nothing was sent.'),
};

const keyOf = ({ organisationId, id: userId }: Principal, params: CourseParams) => ({
  organisationId,
  userId,
  ...params,
});

async function finish(
  db: Database,
  key: ReturnType<typeof keyOf>,
  sent?: SurveySent,
): Promise<MySurvey> {
  const done = await finishMySurvey(db, key, sent);
  if (done !== 'done') {
    throw NOT_KEPT[done]();
  }
  return NOTHING_TO_ASK;
}

/** What a learner is asked after finishing a course. Both answers close it for good. */
export function registerMySurveyRoutes(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    params: CourseParams,
    response: MySurvey,
    handler: async ({ principal, params }) => {
      const found = await findMySurvey(db(), keyOf(principal, params));
      if (found.status !== 'found') {
        throw NOT_KEPT[found.status]();
      }
      return { survey: found.survey };
    },
  });

  // Neither writes a line about the answers to the log, which would name the person.
  api.route({
    method: 'post',
    path: PATH,
    access: 'signed-in',
    params: CourseParams,
    body: AnswerSurveyBody,
    response: MySurvey,
    errors: ['conflict'],
    handler: ({ principal, params, body }) => finish(db(), keyOf(principal, params), body),
  });

  api.route({
    method: 'post',
    path: `${PATH}/skip`,
    access: 'signed-in',
    params: CourseParams,
    response: MySurvey,
    errors: ['conflict'],
    handler: ({ principal, params }) => finish(db(), keyOf(principal, params)),
  });
}
