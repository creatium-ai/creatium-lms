import 'server-only';
import type {
  DomainJoinSettings,
  GroupRoleMapping,
  Permission,
  Role,
  ScimToken,
} from '@open-lms/contracts';
import type { ApiResult } from '../../../../../_api/admin-call';
import { fetchDomainJoin } from '../../../../../_api/domain-join';
import { fetchGroupRoleMappings } from '../../../../../_api/group-role-mappings';
import { asShown } from '../../../../../_api/one-admin';
import { fetchScimTokens } from '../../../../../_api/scim-tokens';
import { fetchSignInWays, type SignInWays } from '../../../../../_auth/sign-in-ways';
import { problemOf, type ListProblem } from '../../../../_list/problem';
import { rolesToGive } from './roles';
import { scimAddress } from './scim-address';

/** A mapping, with the name of the team its role is held over when there is one. */
export interface MappingRow extends GroupRoleMapping {
  /** The role as the API has it. `role` is the one shown: there are two admin roles behind Admin. */
  savedRole: Role;
  /** Null across the organisation, and when an older API does not say it. */
  unitName: string | null;
}

export type Loaded<T> = { kind: 'list'; items: T[] } | { kind: 'problem'; problem: ListProblem };

export interface MappingsView {
  /** The roles this person may tie to a group. */
  roles: Role[];
  rows: Loaded<MappingRow>;
}

export interface SyncView {
  /** The address to give a directory; null when this install does not know it. */
  address: string | null;
  tokens: Loaded<ScimToken>;
}

/** What the screen shows. A part the person may not use is null, and is not read. */
export interface SignInView {
  ways: SignInWays;
  mappings: MappingsView | null;
  sync: SyncView | null;
  join?: DomainJoinSettings | { problem: ListProblem };
}

const MAPPINGS: Permission = 'roles.manage';
const PLATFORM: Permission = 'platform.manage';

function loaded<T, Row>(
  answer: ApiResult<{ items: T[] }>,
  rows: (items: T[]) => Row[],
): Loaded<Row> {
  return answer.ok
    ? { kind: 'list', items: rows(answer.data.items) }
    : { kind: 'problem', problem: problemOf(answer) };
}

async function loadMappings(permissions: readonly Permission[]): Promise<MappingsView> {
  const answer = await fetchGroupRoleMappings();
  const rows = loaded(answer, (items) =>
    items.map(({ orgUnitName, ...mapping }) => ({
      ...mapping,
      role: asShown(mapping.role),
      savedRole: mapping.role,
      unitName: orgUnitName ?? null,
    })),
  );
  return { roles: rolesToGive(permissions), rows };
}

async function loadSync(): Promise<SyncView> {
  return {
    address: scimAddress(),
    tokens: loaded(await fetchScimTokens(), (items) => items),
  };
}

async function loadJoin(): Promise<SignInView['join']> {
  const answer = await fetchDomainJoin();
  // An older API does not know this setting.
  if (!answer.ok && answer.kind === 'not_found') {
    return undefined;
  }
  return answer.ok ? answer.data : { problem: problemOf(answer) };
}

/** The sign-in settings this person may use. The API decides again on every change. */
export async function loadSignIn(permissions: readonly Permission[]): Promise<SignInView> {
  const [ways, mappings, sync, join] = await Promise.all([
    fetchSignInWays(),
    permissions.includes(MAPPINGS) ? loadMappings(permissions) : null,
    permissions.includes(PLATFORM) ? loadSync() : null,
    permissions.includes(PLATFORM) ? loadJoin() : undefined,
  ]);
  return { ways, mappings, sync, join };
}
