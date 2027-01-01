import {
  AnswerQuestionBody,
  AnswerQuestionResponse,
  AttemptParams,
  MyQuestions,
  QuestionTryParams,
  type RunningTry,
  type TryResult,
} from '@open-lms/contracts';
import {
  answerQuestion,
  beginTry,
  type Database,
  myQuestions,
  type MyQuestionsNow,
  type QuestionTryRow,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { ownAttempt } from '../learning/own-attempt.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { REFUSED } from './learning-refusals.js';
import { judgeOf, toShown } from './question-answer.js';

const PATH = '/me/attempts/:attemptId/question-tries';
type UseDb = () => Database;

const conflict = (message: string) => () => new ApiError('conflict', message);

const NOT_NOW = {
  ...REFUSED,
  not_questions: conflict('This lesson asks no questions'),
  no_try: conflict('This lesson is done, or there is no try left'),
  nothing_to_ask: conflict('There is no question to ask right now'),
  not_next: conflict('Another question is next, or this one was answered already'),
  not_an_answer: () =>
    new ApiError('validation_failed', 'This is not an answer to the question', [
      { path: 'body.answer', message: 'It does not fit the question' },
    ]),
};

/** The question that is next. What is right is left out here, and nowhere else. */
function toRunning(row: QuestionTryRow | undefined): RunningTry | null {
  const question = row?.finishedAt === null ? row.questions[row.answers.length] : undefined;
  return row && question
    ? {
        tryId: row.id,
        place: row.answers.length + 1,
        total: row.questions.length,
        question: {
          kind: question.kind,
          text: question.text,
          options: question.options.map(({ id, text }) => ({ id, text })),
        },
      }
    : null;
}

function toResult(row: QuestionTryRow | undefined): TryResult | null {
  if (!row || row.score === null || row.passed === null) {
    return null;
  }
  const right = row.answers.filter((answer) => answer.right).length;
  return { score: row.score, right, total: row.questions.length, passed: row.passed };
}

const toMine = ({ set, tries, canBegin }: MyQuestionsNow): MyQuestions => ({
  passPercent: set.passPercent,
  tries: set.tries,
  count: set.count ?? set.questionIds.length,
  triesUsed: tries.length,
  running: toRunning(tries.at(0)),
  last: toResult(tries.find((row) => row.finishedAt !== null)),
  canBegin,
});

function registerTries(api: Api, db: UseDb): void {
  /** How far I am with the questions of one lesson. An attempt of anyone else does not exist here. */
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    params: AttemptParams,
    response: MyQuestions,
    errors: ['not_found', 'conflict', 'opens_after'],
    handler: async ({ principal, params }) => {
      const mine = await ownAttempt(db(), principal, params.attemptId);
      const result = await myQuestions(db(), { ...params, ...mine });
      if (result.status !== 'found') {
        throw NOT_NOW[result.status]();
      }
      return toMine(result);
    },
  });

  /** Begins a try. While one runs, this goes on with it. */
  api.route({
    method: 'post',
    path: PATH,
    access: 'signed-in',
    params: AttemptParams,
    response: MyQuestions,
    errors: ['not_found', 'conflict', 'opens_after'],
    handler: async ({ principal, params, log }) => {
      const mine = await ownAttempt(db(), principal, params.attemptId);
      const result = await beginTry(db(), { ...params, ...mine });
      if (result.status !== 'begun') {
        throw NOT_NOW[result.status]();
      }
      await afterLearning(log, result.attempt?.events, giveNextIn(db()));
      return toMine(result);
    },
  });
}

/** The questions of a lesson, one at a time. */
export function registerMyQuestions(api: Api, db: UseDb): void {
  registerTries(api, db);

  /** Answers the question that is next. What was right comes only now, and only where it is shown. */
  api.route({
    method: 'post',
    path: `${PATH}/:tryId/answers`,
    access: 'signed-in',
    params: QuestionTryParams,
    body: AnswerQuestionBody,
    response: AnswerQuestionResponse,
    errors: ['not_found', 'conflict', 'opens_after'],
    handler: async ({ principal, params, body, log }) => {
      const { place, answer } = body;
      const sent = {
        ...params,
        ...(await ownAttempt(db(), principal, params.attemptId)),
        place,
        judge: judgeOf(answer),
      };
      const result = await answerQuestion(db(), sent);
      if (result.status !== 'answered') {
        throw NOT_NOW[result.status]();
      }
      await afterLearning(log, result.attempt?.events, giveNextIn(db()));
      const { asked, given, set } = result;
      return { ...toMine(result), shown: set.showAnswers ? toShown(asked, given.right) : null };
    },
  });
}
