import 'server-only';
import {
  EnrolmentRule,
  EnrolmentRuleDryRun,
  EnrolmentRuleSaved,
  EnrolmentRulesPage,
  type DueDate,
  type EnrolmentRuleTarget,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const rulesOf = (courseId: string): string =>
  `/courses/${encodeURIComponent(courseId)}/enrolment-rules`;

/** One page of the rules that give people a course. `query` is the API's own query string. */
export const fetchRules = (
  courseId: string,
  query: string,
  session?: ApiSession,
): Promise<ApiResult<EnrolmentRulesPage>> =>
  callAdminApi({ path: `${rulesOf(courseId)}?${query}`, shape: EnrolmentRulesPage }, session);

/** How many people a rule would give the course to now. Saves nothing. */
export const dryRunRule = (
  courseId: string,
  target: EnrolmentRuleTarget,
  session?: ApiSession,
): Promise<ApiResult<EnrolmentRuleDryRun>> =>
  callAdminApi(
    {
      method: 'POST',
      path: `${rulesOf(courseId)}/dry-run`,
      body: { target },
      shape: EnrolmentRuleDryRun,
    },
    session,
  );

/** Saves a rule. Asking again for one that is there already changes nothing. */
export const createRule = (
  courseId: string,
  body: { target: EnrolmentRuleTarget; due?: DueDate },
  session?: ApiSession,
): Promise<ApiResult<EnrolmentRuleSaved>> =>
  callAdminApi(
    { method: 'POST', path: rulesOf(courseId), body, shape: EnrolmentRuleSaved },
    session,
  );

/** Another due date, or none, for everyone a rule covers. `was` is the one the sender saw. */
export const changeRuleDue = (
  courseId: string,
  ruleId: string,
  due: DueDate,
  was: DueDate,
  session?: ApiSession,
): Promise<ApiResult<EnrolmentRule>> =>
  callAdminApi(
    {
      method: 'PATCH',
      path: `${rulesOf(courseId)}/${encodeURIComponent(ruleId)}`,
      body: { due, dueWas: was },
      shape: EnrolmentRule,
    },
    session,
  );

/** Deletes a rule. People only it covered lose the course; what they did stays recorded. */
export const deleteRule = (
  courseId: string,
  ruleId: string,
  dueWas: DueDate,
  session?: ApiSession,
): Promise<ApiResult<null>> =>
  callAdminApi(
    {
      method: 'DELETE',
      path: `${rulesOf(courseId)}/${encodeURIComponent(ruleId)}?${new URLSearchParams({ dueWas: JSON.stringify(dueWas) })}`,
      shape: z.null(),
    },
    session,
  );
