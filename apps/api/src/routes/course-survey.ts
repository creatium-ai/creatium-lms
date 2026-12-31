import {
  CourseParams,
  CourseSurvey,
  SaveSurveyBody,
  SurveyTexts,
  SurveyTextsParams,
  SurveyTextsQuery,
  type SurveyResult,
  type SurveyText,
} from '@open-lms/contracts';
import {
  type Database,
  findSurvey,
  listSurveyTexts,
  saveSurvey,
  type SurveySettings,
  type SurveyTally,
  type SurveyTextRow,
  tallySurvey,
} from '@open-lms/db';
import { z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { iso, noSuchCourse } from './course-shapes.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/survey';
type Question = SurveySettings['questions'][number];

/** Where a page of texts starts: a place that says neither who wrote nor when. */
const TextKey = z.strictObject({ place: z.string().regex(/^[0-9a-f]{32}$/) });

const total = (tallies: readonly SurveyTally[]): number =>
  tallies.reduce((sum, { count }) => sum + count, 0);

function averageOf(tallies: readonly SurveyTally[]): number | null {
  const stars = tallies.reduce((sum, { value, count }) => sum + Number(value) * count, 0);
  return tallies.length === 0 ? null : stars / total(tallies);
}

/** An option that was taken out since is not counted: nobody could read what it said. */
function resultOf({ id, kind, options }: Question, all: readonly SurveyTally[]): SurveyResult {
  const given = all.filter(
    ({ questionId, value }) =>
      questionId === id && (kind !== 'choice' || options.some((option) => option.id === value)),
  );
  return {
    questionId: id,
    answered: total(given),
    average: kind === 'stars' ? averageOf(given) : null,
    counts: given.flatMap(({ value, count }) => (value === null ? [] : [{ value, count }])),
  };
}

async function readSurvey(
  db: Database,
  key: { organisationId: string; courseId: string },
): Promise<CourseSurvey> {
  const survey = await findSurvey(db, key);
  if (!survey) {
    throw noSuchCourse();
  }
  const { answers, tallies } = await tallySurvey(db, key);
  const results = survey.questions.map((question) => resultOf(question, tallies));
  return { ...survey, answers, results };
}

/** Who wrote it, for someone who may read what everyone learned. Units alone do not count here. */
function toText({ text, userId, name, answeredAt }: SurveyTextRow, caller: Principal): SurveyText {
  const isNamed = userId !== null && name !== null && answeredAt !== null;
  return isNamed && caller.permissions.includes('progress.read')
    ? { text, by: { id: userId, name, at: iso(answeredAt) } }
    : { text };
}

function registerSettings(api: Api, db: () => Database): void {
  /** What a course asks after it is finished, and what came of it so far. */
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    response: CourseSurvey,
    handler: ({ principal, params }) =>
      readSurvey(db(), { organisationId: principal.organisationId, ...params }),
  });

  /** Saves the questions as a whole. A new choice about names counts for answers from then on. */
  api.route({
    method: 'put',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    body: SaveSurveyBody,
    response: CourseSurvey,
    errors: ['conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      const saved = await saveSurvey(db(), actor, params.courseId, body);
      if (saved === 'not_found') {
        throw noSuchCourse();
      }
      if (saved === 'changed') {
        throw new ApiError('conflict', 'Feedback settings changed meanwhile, so nothing was saved');
      }
      return readSurvey(db(), { organisationId: principal.organisationId, ...params });
    },
  });
}

export function registerCourseSurveyRoutes(api: Api, db: () => Database): void {
  registerSettings(api, db);

  /** What people wrote for one question, in no order. Empty for one that is not asked any more. */
  api.route({
    method: 'get',
    path: `${PATH}/questions/:questionId/texts`,
    access: ACCESS,
    params: SurveyTextsParams,
    query: SurveyTextsQuery,
    response: SurveyTexts,
    handler: async ({ principal, params, query }) => {
      const key = { organisationId: principal.organisationId, courseId: params.courseId };
      const after = decodeCursor(TextKey, query.cursor)?.place;
      const survey = await findSurvey(db(), key);
      if (!survey) {
        throw noSuchCourse();
      }
      const question = survey.questions.find(({ id }) => id === params.questionId.toLowerCase());
      if (question?.kind !== 'text') {
        return { items: [], nextCursor: null };
      }
      const asked = { ...key, questionId: question.id, limit: query.limit, after };
      const { items, next } = await listSurveyTexts(db(), asked);
      const nextCursor = encodeCursor(next === null ? null : { place: next });
      return { items: items.map((row) => toText(row, principal)), nextCursor };
    },
  });
}
