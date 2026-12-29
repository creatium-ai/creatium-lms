import {
  AssessmentSkillList,
  ListOrgUnitsQuery,
  Skill,
  SkillList,
  SkillNameBody,
} from '@open-lms/contracts';
import { listSkills, saveSkill, type SkillResult } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { decodeCursor, encodeCursor, UnitCursor } from '../http/cursor.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { type UseDb } from './org-tree-answers.js';

const MANAGE = 'org.manage';

function saved(result: SkillResult): Skill {
  if (result === 'not_found') {
    throw new ApiError('not_found', 'There is no such skill');
  }
  if (result === 'name_taken') {
    throw new ApiError('conflict', 'A skill with this name already exists');
  }
  return result;
}

function registerSkillLists(api: Api, db: UseDb): void {
  api.route({
    method: 'get',
    path: '/skills',
    access: MANAGE,
    query: ListOrgUnitsQuery.pick({ cursor: true, limit: true }),
    response: SkillList,
    handler: async ({ principal, query }) => {
      const after = decodeCursor(UnitCursor, query.cursor);
      const { items, next } = await listSkills(db(), principal.organisationId, query.limit, after);
      return { items, nextCursor: next && encodeCursor(next) };
    },
  });

  api.route({
    method: 'get',
    path: '/assessment-skills',
    access: 'courses.manage',
    query: ListOrgUnitsQuery.pick({ cursor: true, limit: true }),
    response: AssessmentSkillList,
    handler: async ({ principal, query }) => {
      const after = decodeCursor(UnitCursor, query.cursor);
      const { items, next } = await listSkills(db(), principal.organisationId, query.limit, after);
      return {
        items: items.map(({ id, name }) => ({ id, name })),
        nextCursor: next && encodeCursor(next),
      };
    },
  });
}

export function registerSkillRoutes(api: Api, db: UseDb): void {
  registerSkillLists(api, db);
  api.route({
    method: 'post',
    path: '/skills',
    access: MANAGE,
    body: SkillNameBody,
    response: Skill,
    status: 201,
    handler: async ({ principal, requestId, body }) =>
      saved(await saveSkill(db(), actorOf(principal, requestId), body.name)),
  });

  api.route({
    method: 'patch',
    path: '/skills/:id',
    access: MANAGE,
    params: Skill.pick({ id: true }),
    body: SkillNameBody,
    response: Skill,
    handler: async ({ principal, requestId, body, params }) =>
      saved(await saveSkill(db(), actorOf(principal, requestId), body.name, params.id)),
  });
}
