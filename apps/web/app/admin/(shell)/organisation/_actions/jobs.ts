'use server';
import {
  JobDetail,
  JobPage,
  JobSaved,
  OrgUnitParams,
  PersonJob,
  SaveJobTargets,
  SetJobTitle,
} from '@open-lms/contracts';
import { callAdminApi } from '../../../../_api/admin-call';

const invalid = { ok: false as const, kind: 'invalid' as const, paths: [] };
export async function jobPage(id: string, offset = 0) {
  if (!OrgUnitParams.safeParse({ id }).success || !JobPage.safeParse({ offset }).success) {
    return invalid;
  }
  return callAdminApi({ path: '/job-roles/' + id + '?offset=' + offset, shape: JobDetail });
}
export async function personJob(id: string, offset = 0) {
  if (!OrgUnitParams.safeParse({ id }).success || !JobPage.safeParse({ offset }).success) {
    return invalid;
  }
  return callAdminApi({ path: '/people/' + id + '/job-title?offset=' + offset, shape: PersonJob });
}
export async function saveTargets(id: string, input: SaveJobTargets) {
  const body = SaveJobTargets.safeParse(input);
  if (!OrgUnitParams.safeParse({ id }).success || !body.success) {
    return invalid;
  }
  return callAdminApi({
    path: '/job-roles/' + id + '/targets',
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
