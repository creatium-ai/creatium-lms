import 'server-only';
import {
  AtRiskList,
  LearningSummary,
  UnitProgressList,
  type AllLearnersFileQuery,
} from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';
import type { ApiCallContext, ApiResult as AnswerOf } from './call';
import { callApiFile } from './call-file';

/** Learning over a period, for the people this person may see. `query` is the API's own. */
export const fetchLearningSummary = (
  query: string,
  session?: ApiSession,
): Promise<ApiResult<LearningSummary>> =>
  callAdminApi({ path: `/progress/summary?${query}`, shape: LearningSummary }, session);

/** One page of units, each with how far its people are. `timeoutMs` is for who can do without. */
export const fetchUnitProgress = (
  query: string,
  session?: ApiSession,
  timeoutMs?: number,
): Promise<ApiResult<UnitProgressList>> =>
  callAdminApi({ path: `/progress/units?${query}`, shape: UnitProgressList, timeoutMs }, session);

/** One page of who may not finish in time, for the people this person may see. */
export const fetchAtRisk = (query: string, session?: ApiSession): Promise<ApiResult<AtRiskList>> =>
  callAdminApi({ path: `/progress/at-risk?${query}`, shape: AtRiskList }, session);

/** The learners of every course, or of one team in every course, as a CSV file. */
export const fetchAllLearnersCsv = (
  query: AllLearnersFileQuery,
  context?: ApiCallContext,
): Promise<AnswerOf<ArrayBuffer>> =>
  callApiFile({ method: 'GET', path: '/progress/learners/export', query }, context);
