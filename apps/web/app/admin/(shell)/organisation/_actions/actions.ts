'use server';

import { JobRoleBody, OrgUnitParams, RenameJobRoleBody, type JobRole } from '@open-lms/contracts';
import type { ApiResult } from '../../../../_api/admin-call';
import { saveJobRole } from '../../../../_api/org-units';
import { changeUnit, type UnitChangeResult } from './change';
import { changeMember, type MemberResult } from './member';

// A server action, so Next.js checks that a call comes from this site before it runs. The
// argument is typed for the screens only: it is read again as untrusted input.
export async function changeUnitAction(action: unknown): Promise<UnitChangeResult> {
  return changeUnit(action);
}

export async function saveJobRoleAction(input: unknown): Promise<ApiResult<JobRole>> {
  const parsed = JobRoleBody.or(RenameJobRoleBody.extend(OrgUnitParams.shape)).safeParse(input);
  if (!parsed.success) {
    return { ok: false, kind: 'invalid', paths: [] };
  }
  const { data } = parsed;
  return 'id' in data
    ? saveJobRole(data.name, { id: data.id, name: data.expectedName })
    : saveJobRole(data.name);
}

export async function changeMemberAction(
  unitId: unknown,
  userId: unknown,
  change: unknown,
): Promise<MemberResult> {
  return changeMember(unitId, userId, change);
}
