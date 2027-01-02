import 'server-only';
import {
  Question,
  QuestionList,
  type AddQuestionBody,
  type SaveQuestionBody,
} from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const QUESTIONS = '/questions';
const one = (id: string): string => `${QUESTIONS}/${encodeURIComponent(id)}`;

/** One page of the question bank, newest first. `query` is the API's own query string. */
export const fetchQuestions = (
  query: string,
  session?: ApiSession,
): Promise<ApiResult<QuestionList>> =>
  callAdminApi({ path: `${QUESTIONS}?${query}`, shape: QuestionList }, session);

export const addQuestion = (
  body: AddQuestionBody,
  session?: ApiSession,
): Promise<ApiResult<Question>> =>
  callAdminApi({ method: 'POST', path: QUESTIONS, body, shape: Question }, session);

export const saveQuestion = (
  id: string,
  body: SaveQuestionBody,
  session?: ApiSession,
): Promise<ApiResult<Question>> =>
  callAdminApi({ method: 'PUT', path: one(id), body, shape: Question }, session);

/** Puts a question away, or offers it again. */
export const setQuestionArchived = (
  id: string,
  archived: boolean,
  session?: ApiSession,
): Promise<ApiResult<Question>> =>
  callAdminApi(
    { method: 'POST', path: `${one(id)}/${archived ? 'archive' : 'restore'}`, shape: Question },
    session,
  );
