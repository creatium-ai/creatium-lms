import {
  JobRole,
  JobRoleBody,
  JobRoleList,
  ListJobRolesQuery,
  OrgUnitParams,
  RenameJobRoleBody,
} from '@open-lms/contracts';
import { deleteJobRole, listJobRoles, saveJobRole, type JobDeleted } from '@open-lms/db';
import { z } from 'zod';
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

function gone(result: JobDeleted): undefined {
  if (!('refused' in result)) {
    return undefined;
  }
  switch (result.refused) {
    case 'not_found':
      throw new ApiError('not_found', 'There is no such job title');
    case 'synced':
      throw new ApiError('conflict', 'A sync manages this job title');
    case 'in_use':
      throw new ApiError('conflict', 'People still have this job title', [
        { path: 'people', message: `People who have it: ${result.people}` },
      ]);
  }
}

/** Refused while anyone has the title. */
function registerDelete(api: Api, db: UseDb): void {
  api.route({
    method: 'delete',
    path: `${path}/:id`,
    access,
    params: OrgUnitParams,
    response: z.undefined(),
    status: 204,
    handler: async ({ principal, requestId, params }) =>
      gone(await deleteJobRole(db(), actorOf(principal, requestId), params.id)),
  });
}

export function registerJobRoleRoutes(api: Api, db: UseDb): void {
  registerDelete(api, db);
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
