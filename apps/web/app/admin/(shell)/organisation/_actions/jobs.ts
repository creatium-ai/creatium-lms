'use server';
import {
  JobDetail,
  JobPage,
  JobSaved,
  ListJobRolesQuery,
  OrgUnitParams,
  PersonJob,
  SaveJobTargets,
  SetJobTitle,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi } from '../../../../_api/admin-call';

const JOBS = '/job-roles/';
const invalid = { ok: false as const, kind: 'invalid' as const, paths: [] };
type Cursors = { cursor?: string; targetCursor?: string };
export async function jobPage(id: string, positions: Cursors = {}) {
  const query = JobPage.safeParse(positions);
  if (!query.success) {
    return { ...invalid, paths: query.error.issues.map(({ path }) => 'query.' + path.join('.')) };
  }
  if (!OrgUnitParams.safeParse({ id }).success) {
    return invalid;
  }
  const params = new URLSearchParams();
  const { cursor, targetCursor } = query.data;
  if (cursor) {
    params.set('cursor', cursor);
  }
  if (targetCursor) {
    params.set('targetCursor', targetCursor);
  }
  const path = JOBS + id + (params.size ? '?' + params.toString() : '');
  return callAdminApi({ path, shape: JobDetail });
}
export async function personJob(id: string, cursor?: string) {
  if (!ListJobRolesQuery.safeParse({ cursor }).success) {
    return { ...invalid, paths: ['query.cursor'] };
  }
  if (!OrgUnitParams.safeParse({ id }).success) {
    return invalid;
  }
  const query = cursor ? '?cursor=' + encodeURIComponent(cursor) : '';
  return callAdminApi({ path: '/people/' + id + '/job-title' + query, shape: PersonJob });
}
/** The API refuses it while anyone has the title. */
export async function deleteTitle(id: string) {
  if (!OrgUnitParams.safeParse({ id }).success) {
    return invalid;
  }
  // The API answers a delete with no body, which reads as null.
  return callAdminApi({ path: JOBS + id, method: 'DELETE', shape: z.null() });
}
export async function saveTargets(id: string, input: SaveJobTargets) {
  const body = SaveJobTargets.safeParse(input);
  if (!OrgUnitParams.safeParse({ id }).success || !body.success) {
    return invalid;
  }
  return callAdminApi({
    path: JOBS + id + '/targets',
    method: 'PUT',
    body: body.data,
    shape: JobSaved,
  });
}
export async function assignTitle(
  id: string,
  jobRoleId: string | null,
  expectedJobRoleId: string | null,
) {
  const body = SetJobTitle.safeParse({ jobRoleId, expectedJobRoleId });
  if (!OrgUnitParams.safeParse({ id }).success || !body.success) {
    return invalid;
  }
  return callAdminApi({
    path: '/people/' + id + '/job-title',
    method: 'PUT',
    body: body.data,
    shape: JobSaved,
  });
}
