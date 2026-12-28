import {
  JobRole,
  JobRoleBody,
  JobRoleList,
  ListJobRolesQuery,
  OrgUnitParams,
  RenameJobRoleBody,
} from '@open-lms/contracts';
import { listJobRoles, saveJobRole } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { decodeCursor, encodeCursor, UnitCursor } from '../http/cursor.js';
import type { Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import type { UseDb } from './org-tree-answers.js';

const path = '/job-roles';
const access = 'org.manage';

function saved(result: Awaited<ReturnType<typeof saveJobRole>>): JobRole {
  if (!('refused' in result)) {
    return result;
  }
  switch (result.refused) {
    case 'not_found':
      throw new ApiError('not_found', 'There is no such job title');
    case 'synced':
      throw new ApiError('conflict', 'A sync manages this job title');
    case 'changed':
      throw new ApiError('conflict', 'The job title has changed', [
        { path: 'body.expectedName', message: 'Read the current title before renaming it' },
      ]);
    case 'name_taken':
      throw new ApiError('conflict', 'This job title already exists', [
        { path: 'body.name', message: 'This name is taken' },
      ]);
  }
}

export function registerJobRoleRoutes(api: Api, db: UseDb): void {
  api.route({
    method: 'get',
    path,
    access,
    query: ListJobRolesQuery,
    response: JobRoleList,
    handler: async ({ principal, query }) => {
      const after = decodeCursor(UnitCursor, query.cursor);
      const page = await listJobRoles(db(), principal.organisationId, query.limit, after);
      return { items: page.items, nextCursor: page.next && encodeCursor(page.next) };
    },
  });

  api.route({
    method: 'post',
    path,
    access,
    body: JobRoleBody,
    response: JobRole,
    status: 201,
    handler: async ({ principal, requestId, body }) =>
      saved(await saveJobRole(db(), actorOf(principal, requestId), body.name)),
  });

  api.route({
    method: 'patch',
    path: `${path}/:id`,
    access,
    params: OrgUnitParams,
    body: RenameJobRoleBody,
    response: JobRole,
    handler: async ({ principal, requestId, params, body }) =>
      saved(
        await saveJobRole(db(), actorOf(principal, requestId), body.name, {
          id: params.id,
          name: body.expectedName,
        }),
      ),
  });
}
