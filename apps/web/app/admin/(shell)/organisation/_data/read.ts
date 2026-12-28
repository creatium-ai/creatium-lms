import 'server-only';
import {
  ListOrgUnitsQuery,
  SkillList,
  type JobRoleList,
  type OrgUnit,
  type OrgUnitList,
  type OrgUnitMemberList,
  type UnitRoleHolderList,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult } from '../../../../_api/admin-call';
import type { Me } from '../../../../_api/me';
import {
  fetchJobRoles,
  fetchManagers,
  fetchMembers,
  fetchUnit,
  fetchUnits,
} from '../../../../_api/org-units';
import { answerOf, type Answer } from './answer';
import { readUnitPage, type UnitPage } from './unit-page';

const Id = z.guid();
const { cursor: Cursor, q: Search } = ListOrgUnitsQuery.shape;

const Query = z.discriminatedUnion('view', [
  z.strictObject({
    view: z.literal('units'),
    parent: Id.optional(),
    q: Search,
    cursor: Cursor,
    /** How far each unit is, too. Not for a search. */
    progress: z.literal('true').optional(),
  }),
  z.strictObject({ view: z.literal('jobs'), cursor: Cursor }),
  z.strictObject({ view: z.literal('unit'), id: Id }),
  z.strictObject({
    view: z.literal('members'),
    id: Id,
    below: z.literal('true').optional(),
    q: Search,
    cursor: Cursor,
  }),
  z.strictObject({ view: z.literal('skills'), cursor: Cursor }),
  z.strictObject({ view: z.literal('managers'), id: Id, cursor: Cursor }),
]);
type Query = z.infer<typeof Query>;

export type DataOf =
  | JobRoleList
  | OrgUnitList
  | UnitPage
  | OrgUnit
  | OrgUnitMemberList
  | UnitRoleHolderList
  | SkillList;

function askSkills(cursor?: string): Promise<ApiResult<SkillList>> {
  const suffix = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return callAdminApi({ path: `/skills${suffix}`, shape: SkillList });
}

function askUnits(query: Extract<Query, { view: 'units' }>, me: Me): Promise<ApiResult<UnitPage>> {
  const page = { parentId: query.parent, cursor: query.cursor };
  return query.progress ? readUnitPage(page, me) : fetchUnits({ ...page, q: query.q });
}

function ask(query: Query, me: Me): Promise<ApiResult<DataOf>> {
  switch (query.view) {
    case 'skills':
    case 'jobs':
      if (!me.permissions.includes('org.manage')) {
        return Promise.resolve({ ok: false, kind: 'forbidden' });
      }
      return query.view === 'jobs' ? fetchJobRoles(query.cursor) : askSkills(query.cursor);
    case 'units':
      return askUnits(query, me);
    case 'unit':
      return fetchUnit(query.id);
    case 'members':
      return fetchMembers(query.id, {
        descendants: query.below === 'true',
        q: query.q,
        cursor: query.cursor,
      });
    default:
      return fetchManagers(query.id, query.cursor ?? null);
  }
}

/** One read from the open Teams page, including its job titles and skills. */
export async function readData(params: URLSearchParams, me: Me): Promise<Answer<DataOf>> {
  const query = Query.safeParse(Object.fromEntries(params));
  if (!query.success) {
    return { ok: false, problem: 'error', requestId: null };
  }
  return answerOf(await ask(query.data, me));
}
