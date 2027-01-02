import {
  MySkillParams,
  MySkillPlanStep,
  PersonParams,
  PersonSkillPlans,
  SKILL_PLAN_LIMITS,
  SkillPlanAnswer,
  SkillPlanParams,
  SkillPlanStep,
  type SkillPlanSummary,
} from '@open-lms/contracts';
import {
  changeSkillPlan,
  type Database,
  listSkillPlans,
  readSkillPlan,
  readSkillPlanOf,
  type SkillPlanFound,
  type SkillPlanResult,
  type SkillPlanRow,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { scopeOf } from '../http/access.js';
import { changesOverUnits, overUnits, type Api } from '../http/route.js';
import { actorOf, NO_SUCH_PERSON } from '../people/answer.js';

const ACCESS = overUnits('progress.read');
const CHANGE = changesOverUnits('progress.read');
const MINE = '/me/skills/:skillId/plan';
const THEIRS = '/progress/people/:id/skill-plans';
const ONE = `${THEIRS}/:skillId`;

const noSuchPerson = () => new ApiError('not_found', NO_SUCH_PERSON);
const REFUSED: Record<Exclude<SkillPlanResult, 'saved'>, () => ApiError> = {
  not_found: noSuchPerson,
  missing_skill: () => new ApiError('not_found', 'This person does not have this skill'),
  own: () => new ApiError('forbidden', 'You cannot review your own plan'),
  changed: () => changedMeanwhile('this plan', ['body.revision']),
  not_now: () =>
    new ApiError('conflict', 'This step does not fit the plan', [
      { path: 'body.step', message: 'Read the plan again' },
    ]),
};

const refuseUnlessSaved = (result: SkillPlanResult): void => {
  if (result !== 'saved') {
    throw REFUSED[result]();
  }
};

const sideOf = (isLearner: boolean): SkillPlanSummary['offeredBy'] =>
  isLearner ? 'learner' : 'reviewer';
const toSummary = ({
  skill,
  targetLevel,
  state,
  offeredByLearner,
  level,
  revision,
}: SkillPlanRow) => ({
  skill,
  targetLevel,
  state,
  offeredBy: sideOf(offeredByLearner),
  level,
  revision,
});
const toAnswer = (found: SkillPlanFound | undefined) => ({
  plan: found
    ? {
        ...toSummary(found),
        entries: found.entries.map(({ byLearner, createdAt, ...entry }) => ({
          ...entry,
          by: sideOf(byLearner),
          at: createdAt.toISOString(),
        })),
        more: found.more,
      }
    : null,
});

/** The plan of the person who asks, for one skill. */
function registerMine(api: Api, db: () => Database): void {
  const read = async (organisationId: string, userId: string, skillId: string) =>
    toAnswer(
      await readSkillPlan(db(), { organisationId, userId, skillId }, SKILL_PLAN_LIMITS.entries),
    );
  api.route({
    method: 'get',
    path: MINE,
    access: 'signed-in',
    params: MySkillParams,
    response: SkillPlanAnswer,
    handler: ({ principal: { organisationId, id }, params }) =>
      read(organisationId, id, params.skillId),
  });
  api.route({
    method: 'post',
    path: MINE,
    access: 'signed-in',
    params: MySkillParams,
    body: MySkillPlanStep,
    response: SkillPlanAnswer,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { skillId }, body }) => {
      const asked = { userId: principal.id, skillId, ...body };
      refuseUnlessSaved(await changeSkillPlan(db(), actorOf(principal, requestId), asked));
      return read(principal.organisationId, principal.id, skillId);
    },
  });
}

function registerTheirs(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: THEIRS,
    access: ACCESS,
    params: PersonParams,
    response: PersonSkillPlans,
    errors: ['not_found'],
    handler: async ({ principal, scope, params: { id } }) => {
      // An auditor reads about everybody, and can still review the people of one team.
      const changes = principal.id === id ? undefined : scopeOf(principal, CHANGE);
      const found = await listSkillPlans(db(), scope, id, SKILL_PLAN_LIMITS.skills, changes);
      if (!found) {
        throw noSuchPerson();
      }
      return { ...found, plans: found.plans.map(toSummary) };
    },
  });
  api.route({
    method: 'get',
    path: ONE,
    access: ACCESS,
    params: SkillPlanParams,
    response: SkillPlanAnswer,
    errors: ['not_found'],
    handler: async ({ scope, params: { id: userId, skillId } }) => {
      const asked = { userId, skillId };
      const found = await readSkillPlanOf(db(), scope, asked, SKILL_PLAN_LIMITS.entries);
      if (found === null) {
        throw noSuchPerson();
      }
      return toAnswer(found);
    },
  });
}

/** Skill plans: a level to reach that a person and who reviews them agree on. It sets no level. */
export function registerSkillPlanRoutes(api: Api, db: () => Database): void {
  registerMine(api, db);
  registerTheirs(api, db);
  api.route({
    method: 'post',
    path: ONE,
    access: CHANGE,
    params: SkillPlanParams,
    body: SkillPlanStep,
    response: SkillPlanAnswer,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, scope, requestId, params: { id: userId, skillId }, body }) => {
      const asked = { userId, skillId, scope, ...body };
      refuseUnlessSaved(await changeSkillPlan(db(), actorOf(principal, requestId), asked));
      const key = { organisationId: principal.organisationId, userId, skillId };
      return toAnswer(await readSkillPlan(db(), key, SKILL_PLAN_LIMITS.entries));
    },
  });
}
