import {
  AddQuestionBody,
  Question,
  QuestionList,
  QuestionListQuery,
  QuestionParams,
  SaveQuestionBody,
} from '@open-lms/contracts';
import {
  addQuestion,
  type Database,
  findQuestion,
  listQuestions,
  questionCategories,
  type QuestionResult,
  type QuestionRow,
  saveQuestion,
  setQuestionArchived,
} from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { EnrolmentListKey, iso, isoOrNull } from './course-shapes.js';

const ACCESS = 'courses.manage';
const PATH = '/questions';
const ONE = `${PATH}/:questionId`;
const policy = peoplePolicy(ACCESS);
type UseDb = () => Database;

const toQuestion = (row: QuestionRow): Question => ({
  id: row.id,
  kind: row.kind,
  text: row.text,
  options: row.options,
  accepted: row.accepted,
  explanation: row.explanation,
  category: row.category,
  archivedAt: isoOrNull(row.archivedAt),
  createdAt: iso(row.createdAt),
  updatedAt: iso(row.updatedAt),
});

/** Nothing typed is the same as none. */
const valuesOf = <Body extends { explanation: string | null; category: string | null }>(
  body: Body,
) => ({ ...body, explanation: body.explanation || null, category: body.category || null });

const noSuchQuestion = () => new ApiError('not_found', 'There is no such question');

function answer(result: QuestionResult): Question {
  switch (result.status) {
    case 'done':
      return toQuestion(result.question);
    case 'not_found':
      throw noSuchQuestion();
    case 'changed_elsewhere':
      throw new ApiError('conflict', 'This question was changed since it was read');
    case 'not_allowed':
      throw refusalOf(result.status);
  }
}

function registerReads(api: Api, db: UseDb): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    query: QuestionListQuery,
    response: QuestionList,
    handler: async ({ principal: { organisationId }, query }) => {
      const { cursor, ...filter } = query;
      const after = decodeCursor(EnrolmentListKey, cursor);
      const page = await listQuestions(db(), { ...filter, organisationId, after });
      return {
        items: page.items.map(toQuestion),
        nextCursor: encodeCursor(page.next),
        total: page.total,
        categories: await questionCategories(db(), organisationId),
      };
    },
  });

  api.route({
    method: 'get',
    path: ONE,
    access: ACCESS,
    params: QuestionParams,
    response: Question,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const row = await findQuestion(db(), principal.organisationId, params.questionId);
      if (!row) {
        throw noSuchQuestion();
      }
      return toQuestion(row);
    },
  });
}

function registerWrites(api: Api, db: UseDb): void {
  api.route({
    method: 'post',
    path: PATH,
    access: ACCESS,
    body: AddQuestionBody,
    response: Question,
    status: 201,
    handler: async ({ principal, requestId, body }) =>
      answer(await addQuestion(db(), actorOf(principal, requestId), policy, valuesOf(body))),
  });

  /** The whole question. Who saw it as it was before someone else's change gets `conflict`. */
  api.route({
    method: 'put',
    path: ONE,
    access: ACCESS,
    params: QuestionParams,
    body: SaveQuestionBody,
    response: Question,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      const { seenUpdatedAt, ...values } = body;
      const change = { values: valuesOf(values), seen: new Date(seenUpdatedAt) };
      const actor = actorOf(principal, requestId);
      return answer(await saveQuestion(db(), actor, policy, params.questionId, change));
    },
  });
}

function registerArchive(api: Api, db: UseDb): void {
  for (const [action, archived] of [
    ['archive', true],
    ['restore', false],
  ] as const) {
    api.route({
      method: 'post',
      path: `${ONE}/${action}`,
      access: ACCESS,
      params: QuestionParams,
      response: Question,
      errors: ['not_found'],
      handler: async ({ principal, requestId, params }) => {
        const actor = actorOf(principal, requestId);
        return answer(await setQuestionArchived(db(), actor, policy, params.questionId, archived));
      },
    });
  }
}

/** The question bank. It holds the right answers, so there is no way to it for a learner. */
export function registerQuestionRoutes(api: Api, db: UseDb): void {
  registerReads(api, db);
  registerWrites(api, db);
  registerArchive(api, db);
}
