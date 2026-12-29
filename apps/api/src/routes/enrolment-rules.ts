import { z } from 'zod';
import {
  ChangeEnrolmentRuleBody,
  CourseRulesParams,
  DeleteEnrolmentRuleQuery,
  EnrolmentRule,
  EnrolmentRuleDryRun,
  EnrolmentRuleDryRunBody,
  EnrolmentRuleParams,
  EnrolmentRuleSaved,
  EnrolmentRulesPage,
  EnrolmentRulesQuery,
  NewEnrolmentRuleBody,
  type EnrolmentRuleTarget,
} from '@open-lms/contracts';
import {
  changeRuleDue,
  createEnrolmentRule,
  deleteEnrolmentRule,
  dryRunEnrolmentRule,
  listEnrolmentRules,
  type Circle,
  type Database,
  type RuleCreateResult,
  type RuleRecord,
} from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { EnrolmentListKey, iso, noSuchCourse } from './course-shapes.js';
import { dueMoved, duePassed } from './due-errors.js';

const ACCESS = 'enrolments.manage';
const RULES = '/courses/:courseId/enrolment-rules';

const toRule = (rule: RuleRecord): EnrolmentRule => ({ ...rule, createdAt: iso(rule.createdAt) });

const NO_SUCH: Record<EnrolmentRuleTarget['kind'], string> = {
  group: 'There is no such group',
  unit: 'There is no such unit',
  organisation: 'There is no such organization',
  course: 'There is no such course to finish first',
};

function missing(what: 'course_not_found' | 'target_not_found', target: EnrolmentRuleTarget) {
  if (what === 'course_not_found') {
    return noSuchCourse();
  }
  return new ApiError('not_found', NO_SUCH[target.kind]);
}

function leadsBack({ courses }: Circle): ApiError {
  const names = courses.map(({ title }) => title).join(', ');
  return new ApiError(
    'course_circle',
    `This would go in a circle: ${names}`,
    courses.map(({ id, title }) => ({ path: id, message: title })),
  );
}

const noSuchRule = () => new ApiError('not_found', 'There is no such rule on this course');

const NOT_CHANGED = { not_found: noSuchRule, due_passed: duePassed, due_moved: dueMoved };

function notSaved(
  result: Exclude<RuleCreateResult, { rule: unknown }>,
  target: EnrolmentRuleTarget,
): ApiError {
  switch (result.status) {
    case 'circle':
      return leadsBack(result);
    case 'due_passed':
      return duePassed();
    case 'differs':
      return new ApiError(
        'conflict',
        'They have this course already, with another due date. Change that rule instead.',
      );
    default:
      return missing(result.status, target);
  }
}

function registerList(api: Api, db: () => Database): void {
  /** The rules that enrol people into the course, oldest first. */
  api.route({
    method: 'get',
    path: RULES,
    access: ACCESS,
    params: CourseRulesParams,
    query: EnrolmentRulesQuery,
    response: EnrolmentRulesPage,
    errors: ['not_found'],
    handler: async ({ principal, params, query }) => {
      const page = await listEnrolmentRules(db(), {
        organisationId: principal.organisationId,
        courseId: params.courseId,
        after: decodeCursor(EnrolmentListKey, query.cursor),
        limit: query.limit,
      });
      if (!page) {
        throw noSuchCourse();
      }
      return { items: page.items.map(toRule), nextCursor: encodeCursor(page.next) };
    },
  });
}

function registerDryRun(api: Api, db: () => Database): void {
  /** How many people a rule would enrol now, and whether it is there already. Nothing is written. */
  api.route({
    method: 'post',
    path: `${RULES}/dry-run`,
    access: ACCESS,
    params: CourseRulesParams,
    body: EnrolmentRuleDryRunBody,
    response: EnrolmentRuleDryRun,
    errors: ['not_found', 'course_circle'],
    handler: async ({ principal, params, body }) => {
      const { organisationId } = principal;
      const result = await dryRunEnrolmentRule(db(), { organisationId, ...params, ...body });
      if (result.status === 'circle') {
        throw leadsBack(result);
      }
      if (result.status !== 'counted') {
        throw missing(result.status, body.target);
      }
      const { status: _, ...counts } = result;
      return { ...counts, wouldEnrol: counts.people - counts.alreadyEnrolled };
    },
  });
}

function registerChange(api: Api, db: () => Database): void {
  /** Another due date, or none, for everyone the rule covers. Who it covers never changes. */
  api.route({
    method: 'patch',
    path: `${RULES}/:ruleId`,
    access: ACCESS,
    params: EnrolmentRuleParams,
    body: ChangeEnrolmentRuleBody,
    response: EnrolmentRule,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      const result = await changeRuleDue(db(), actor, { ...params, ...body });
      if (result.status !== 'changed') {
        throw NOT_CHANGED[result.status]();
      }
      return toRule(result.rule);
    },
  });
}

export function registerEnrolmentRuleRoutes(api: Api, db: () => Database): void {
  registerList(api, db);
  registerDryRun(api, db);
  registerChange(api, db);

  /**
   * Saves a rule and enrols everyone it covers before answering. From then on people are enrolled
   * as they come to match and lose the course as they stop to, unless something else holds it.
   */
  api.route({
    method: 'post',
    path: RULES,
    access: ACCESS,
    params: CourseRulesParams,
    body: NewEnrolmentRuleBody,
    response: EnrolmentRuleSaved,
    status: (saved) => (saved.created ? 201 : 200),
    statuses: [201, 200],
    errors: ['not_found', 'conflict', 'course_circle'],
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      const result = await createEnrolmentRule(db(), actor, { ...params, ...body });
      if (!('rule' in result)) {
        throw notSaved(result, body.target);
      }
      return { ...toRule(result.rule), created: result.status === 'created' };
    },
  });

  registerDelete(api, db);
}

/** Deletes a rule. People only it covered lose the course; what they did stays recorded. */
function registerDelete(api: Api, db: () => Database): void {
  api.route({
    method: 'delete',
    path: `${RULES}/:ruleId`,
    access: ACCESS,
    params: EnrolmentRuleParams,
    query: DeleteEnrolmentRuleQuery,
    response: z.null(),
    status: 204,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, query }) => {
      const actor = actorOf(principal, requestId);
      const request = { ...params, ...(query.dueWas && { dueWas: query.dueWas }) };
      const result = await deleteEnrolmentRule(db(), actor, request);
      if (result === 'not_found') {
        throw noSuchRule();
      }
      if (result === 'due_moved') {
        throw new ApiError(
          'conflict',
          'The due date changed. Review it before removing the assignment.',
          [{ path: 'query.dueWas', message: 'This is not the due date any more' }],
        );
      }
      return null;
    },
  });
}
