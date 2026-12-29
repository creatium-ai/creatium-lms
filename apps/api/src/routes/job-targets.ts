import {
  JobDetail,
  JobPage,
  JobSaved,
  JOB_TARGET_LIMIT,
  OrgUnitParams,
  PersonJob,
  SaveJobTargets,
  SetJobTitle,
} from '@open-lms/contracts';
import { readJob, readPersonJob, saveJobTargets, setJobTitle } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { anyOf, type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import type { UseDb } from './org-tree-answers.js';

const access = 'org.manage';
const params = OrgUnitParams;
const person = '/people/:id/job-title';

function saved(answer: Awaited<ReturnType<typeof saveJobTargets>>, field: 'title' | 'targets') {
  switch (answer) {
    case 'saved':
      return { saved: true as const };
    case 'synced':
      throw new ApiError('conflict', 'A sync manages this job title', [
        { path: 'body.jobRoleId', message: 'Synced title' },
      ]);
    case 'changed':
      if (field === 'title') {
        throw new ApiError('conflict', 'The job title has changed', [
          { path: 'body.expectedJobRoleId', message: 'Read the current job title' },
        ]);
      }
      throw new ApiError('conflict', 'Skills needed have changed. Reload before saving.', [
        { path: 'body.expected', message: 'Read the current targets' },
      ]);
    case 'missing_skill':
      throw new ApiError('not_found', 'A skill is no longer available');
    case 'not_found':
      throw new ApiError('not_found', 'Person or job title not found');
  }
}

function registerPersonJob(api: Api, db: UseDb) {
  api.route({
    method: 'get',
    path: person,
    access: anyOf(access, 'progress.read'),
    params,
    query: JobPage,
    response: PersonJob,
    handler: async ({ principal, params, query }) => {
      const result = await readPersonJob(
        db(),
        principal.organisationId,
        params.id,
        query,
        principal.permissions.includes(access),
      );
      if (!result) {
        throw new ApiError('not_found', 'Person not found');
      }
      return result;
    },
  });
}

function registerAssignment(api: Api, db: UseDb) {
  api.route({
    method: 'put',
    path: person,
    access,
    params,
    body: SetJobTitle,
    response: JobSaved,
    handler: async ({ principal, requestId, params, body }) =>
      saved(
        await setJobTitle(
          db(),
          actorOf(principal, requestId),
          params.id,
          body.jobRoleId,
          body.expectedJobRoleId,
        ),
        'title',
      ),
  });
}

export function registerJobTargets(api: Api, db: UseDb): void {
  registerPersonJob(api, db);
  registerAssignment(api, db);
  api.route({
    method: 'get',
    path: '/job-roles/:id',
    access,
    params,
    query: JobPage,
    response: JobDetail,
    handler: async ({ principal, params, query }) => {
      const result = await readJob(
        db(),
        principal.organisationId,
        params.id,
        query,
        JOB_TARGET_LIMIT,
      );
      if (!result) {
        throw new ApiError('not_found', 'Job title not found');
      }
      if (result === 'too_many') {
        throw new ApiError('conflict', 'Too many skills to edit together');
      }
      return result;
    },
  });
  api.route({
    method: 'put',
    path: '/job-roles/:id/targets',
    access,
    params,
    body: SaveJobTargets,
    response: JobSaved,
    handler: async ({ principal, requestId, params, body }) =>
      saved(await saveJobTargets(db(), actorOf(principal, requestId), params.id, body), 'targets'),
  });
}
