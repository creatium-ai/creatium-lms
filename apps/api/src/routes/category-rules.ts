import { z } from 'zod';
import {
  type CategoryRule,
  CategoryRuleCount,
  CategoryRuleCountBody,
  CategoryRuleParams,
  CategoryRuleSaved,
  CategoryRulesPage,
  CategoryRulesQuery,
  NewCategoryRuleBody,
} from '@open-lms/contracts';
import {
  countCategoryRule,
  createCategoryRule,
  deleteCategoryRule,
  listCategoryRules,
  type CategoryRuleCount as Counted,
  type CategoryRuleCreateResult,
  type CategoryRuleRecord,
  type Database,
} from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { EnrolmentListKey, iso } from './course-shapes.js';
import { duePassed } from './due-errors.js';

const ACCESS = 'enrolments.manage';
const RULES = '/category-rules';

const toRule = (rule: CategoryRuleRecord): CategoryRule => ({
  ...rule,
  createdAt: iso(rule.createdAt),
});

type Refused =
  | Exclude<CategoryRuleCreateResult, { rule: unknown }>['status']
  | Exclude<Counted, { people: number }>['status'];

const REFUSED: Record<Refused, () => ApiError> = {
  category_not_found: () => new ApiError('not_found', 'No course has this category'),
  target_not_found: () => new ApiError('not_found', 'There is no such group or unit'),
  due_passed: duePassed,
  differs: () =>
    new ApiError(
      'conflict',
      'They have this category already, with another due date. Remove that rule first.',
    ),
};

function registerCount(api: Api, db: () => Database): void {
  /** How many courses a rule would give now, and to how many people. Nothing is written. */
  api.route({
    method: 'post',
    path: `${RULES}/dry-run`,
    access: ACCESS,
    body: CategoryRuleCountBody,
    response: CategoryRuleCount,
    errors: ['not_found'],
    handler: async ({ principal, body }) => {
      const result = await countCategoryRule(db(), principal.organisationId, body);
      if (result.status !== 'counted') {
        throw REFUSED[result.status]();
      }
      const { status: _, ...counts } = result;
      return counts;
    },
  });
}

function registerDelete(api: Api, db: () => Database): void {
  /** People lose the courses that nothing else gives them; what they did stays recorded. */
  api.route({
    method: 'delete',
    path: `${RULES}/:ruleId`,
    access: ACCESS,
    params: CategoryRuleParams,
    response: z.null(),
    status: 204,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params }) => {
      const actor = actorOf(principal, requestId);
      if ((await deleteCategoryRule(db(), actor, params.ruleId)) === 'not_found') {
        throw new ApiError('not_found', 'There is no such rule');
      }
      return null;
    },
  });
}

/** Rules that give a whole category: its published courses now, and those that join it later. */
export function registerCategoryRuleRoutes(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: RULES,
    access: ACCESS,
    query: CategoryRulesQuery,
    response: CategoryRulesPage,
    handler: async ({ principal: { organisationId }, query: { cursor, limit } }) => {
      const after = decodeCursor(EnrolmentListKey, cursor);
      const page = await listCategoryRules(db(), { organisationId, after, limit });
      return { items: page.items.map(toRule), nextCursor: encodeCursor(page.next) };
    },
  });

  registerCount(api, db);

  api.route({
    method: 'post',
    path: RULES,
    access: ACCESS,
    body: NewCategoryRuleBody,
    response: CategoryRuleSaved,
    status: (saved) => (saved.created ? 201 : 200),
    statuses: [201, 200],
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, body }) => {
      const result = await createCategoryRule(db(), actorOf(principal, requestId), body);
      if (!('rule' in result)) {
        throw REFUSED[result.status]();
      }
      return { ...toRule(result.rule), created: result.status === 'created' };
    },
  });

  registerDelete(api, db);
}
