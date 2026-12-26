import 'server-only';
import { GroupRoleMappingParams, NewGroupRoleMappingBody, Role } from '@open-lms/contracts';
import {
  createGroupRoleMapping,
  deleteGroupRoleMapping,
  updateGroupRoleMapping,
} from '../../../../../_api/group-role-mappings';
import type { ApiFailure } from '../../../../../_api/admin-call';
import type { ChangeReason } from '../_copy/reasons';
import { changed, FAILED, reasonOf, type Refused } from './outcome';

export type MappingField = 'groupPath' | 'role';
const FIELDS: readonly MappingField[] = ['groupPath', 'role'];
const BODY = 'body.';

export interface Invalid {
  kind: 'invalid';
  fields: MappingField[];
}
export type AddResult = { kind: 'added'; id: string } | Invalid | Refused;
export type ChangeResult = { kind: 'changed' } | Refused;
export type RemoveResult = { kind: 'removed' } | Refused;

/** The fields named, or a plain failure when any of it cannot be put on a field. */
function invalidOf(names: readonly string[]): Invalid | Refused {
  const asked = names.map((name) => (name.startsWith(BODY) ? name.slice(BODY.length) : name));
  const fields = FIELDS.filter((field) => asked.includes(field));
  return fields.length > 0 && asked.every((name) => (FIELDS as readonly string[]).includes(name))
    ? { kind: 'invalid', fields }
    : FAILED;
}

/** Makes a sign-in group give a role. The group is matched exactly, so nothing is tidied. */
export async function addMapping(input: unknown): Promise<AddResult> {
  const body = NewGroupRoleMappingBody.safeParse(input);
  if (!body.success) {
    return invalidOf(body.error.issues.map((issue) => String(issue.path[0])));
  }
  const answer = await createGroupRoleMapping(body.data);
  if (!answer.ok) {
    return answer.kind === 'invalid' ? invalidOf(answer.paths) : reasonOf(answer, 'duplicate');
  }
  changed('group mapping added', answer.data.id);
  return { kind: 'added', id: answer.data.id };
}

/** The group gives another role by now than the page showed. */
const isMoved = (failure: ApiFailure): boolean =>
  failure.kind === 'conflict' && (failure.paths ?? []).includes('seenRole');

const whyKept = (failure: ApiFailure, conflict: ChangeReason): Refused =>
  reasonOf(failure, isMoved(failure) ? 'moved' : conflict);

/** Changes the role a group gives. Every argument is read again as untrusted input. */
export async function changeMappingRole(
  id: unknown,
  role: unknown,
  seenRole: unknown,
): Promise<ChangeResult> {
  const params = GroupRoleMappingParams.safeParse({ id });
  const asked = Role.safeParse(role);
  const seen = Role.safeParse(seenRole);
  if (!params.success || !asked.success || !seen.success) {
    return FAILED;
  }
  const changes = { role: asked.data, seenRole: seen.data };
  const answer = await updateGroupRoleMapping(params.data.id, changes);
  if (!answer.ok) {
    return whyKept(answer, 'change_refused');
  }
  changed('group mapping changed', params.data.id);
  return { kind: 'changed' };
}

/** Removes a mapping. People keep the role until they next sign in, or hold it another way. */
export async function removeMapping(id: unknown, seenRole: unknown): Promise<RemoveResult> {
  const params = GroupRoleMappingParams.safeParse({ id });
  const seen = Role.safeParse(seenRole);
  if (!params.success || !seen.success) {
    return FAILED;
  }
  const answer = await deleteGroupRoleMapping(params.data.id, seen.data);
  if (!answer.ok) {
    return whyKept(answer, 'last_admin');
  }
  changed('group mapping removed', params.data.id);
  return { kind: 'removed' };
}
