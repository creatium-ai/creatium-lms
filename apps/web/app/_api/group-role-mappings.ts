import 'server-only';
import {
  GroupRoleMapping,
  GroupRoleMappingList,
  type GroupRoleMappingChangesBody,
  type NewGroupRoleMappingBody,
  type Role,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const MAPPINGS = '/admin/group-role-mappings';
const one = (id: string): string => `${MAPPINGS}/${encodeURIComponent(id)}`;

/** Every sign-in group that gives a role. The API has no pages for these. */
export const fetchGroupRoleMappings = (
  session?: ApiSession,
): Promise<ApiResult<GroupRoleMappingList>> =>
  callAdminApi({ path: MAPPINGS, shape: GroupRoleMappingList }, session);

export const createGroupRoleMapping = (
  body: NewGroupRoleMappingBody,
  session?: ApiSession,
): Promise<ApiResult<GroupRoleMapping>> =>
  callAdminApi({ method: 'POST', path: MAPPINGS, body, shape: GroupRoleMapping }, session);

/** Changes a mapping: send only what changes, and the role that was seen. */
export const updateGroupRoleMapping = (
  id: string,
  changes: GroupRoleMappingChangesBody,
  session?: ApiSession,
): Promise<ApiResult<GroupRoleMapping>> =>
  callAdminApi({ method: 'PATCH', path: one(id), body: changes, shape: GroupRoleMapping }, session);

/** Removes a mapping that still gives the role that was seen. */
export const deleteGroupRoleMapping = (
  id: string,
  seenRole: Role,
  session?: ApiSession,
): Promise<ApiResult<null>> =>
  // The API answers a delete with no body, which reads as null.
  callAdminApi(
    { method: 'DELETE', path: `${one(id)}?seenRole=${seenRole}`, shape: z.null() },
    session,
  );
