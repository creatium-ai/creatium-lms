import 'server-only';
import {
  CategoryRuleCount,
  CategoryRuleSaved,
  CategoryRulesPage,
  type CategoryRuleCountBody,
  type NewCategoryRuleBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const RULES = '/category-rules';

/** One page of the rules that give a whole category. `query` is the API's own query string. */
export const fetchCategoryRules = (
  query: string,
  session?: ApiSession,
): Promise<ApiResult<CategoryRulesPage>> =>
  callAdminApi({ path: `${RULES}?${query}`, shape: CategoryRulesPage }, session);

/** How many courses a rule would give now, and to how many people. Saves nothing. */
export const countCategoryRule = (
  body: CategoryRuleCountBody,
  session?: ApiSession,
): Promise<ApiResult<CategoryRuleCount>> =>
  callAdminApi(
    { method: 'POST', path: `${RULES}/dry-run`, body, shape: CategoryRuleCount },
    session,
  );

/** Saves a rule. Asking again for one that is there already changes nothing. */
export const createCategoryRule = (
  body: NewCategoryRuleBody,
  session?: ApiSession,
): Promise<ApiResult<CategoryRuleSaved>> =>
  callAdminApi({ method: 'POST', path: RULES, body, shape: CategoryRuleSaved }, session);

export const deleteCategoryRule = (
  ruleId: string,
  session?: ApiSession,
): Promise<ApiResult<null>> =>
  callAdminApi(
    { method: 'DELETE', path: `${RULES}/${encodeURIComponent(ruleId)}`, shape: z.null() },
    session,
  );
