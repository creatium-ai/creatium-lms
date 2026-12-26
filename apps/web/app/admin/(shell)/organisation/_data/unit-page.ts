import 'server-only';
import {
  ORG_UNIT_PAGE_DEFAULT,
  type OrgUnitList,
  type Permission,
  type UnitProgress,
} from '@open-lms/contracts';
import type { ApiResult } from '../../../../_api/admin-call';
import type { Me } from '../../../../_api/me';
import { fetchUnits } from '../../../../_api/org-units';
import { fetchUnitProgress } from '../../../../_api/progress';

const SEE_PROGRESS: Permission = 'progress.read';
/** The teams must not wait for a slow count: they are shown without it. */
const PROGRESS_WAIT_MS = 1500;

/** How many courses the people of a unit and of the units inside it have, and how many are done. */
export type Standing = Pick<UnitProgress, 'enrolments' | 'completed'>;

export interface UnitPage extends OrgUnitList {
  /** By the unit's id. A unit whose progress the viewer may not see is not in it. */
  progress?: Readonly<Record<string, Standing>>;
}

interface PageOfUnits {
  /** Left out: the top of what the viewer may see. */
  parentId?: string;
  cursor?: string;
}

const seesProgress = ({ permissions, unitRoles }: Me): boolean =>
  [{ permissions }, ...(unitRoles ?? [])].some((held) => held.permissions.includes(SEE_PROGRESS));

/** The same page of units as `fetchUnits` reads: both have the API's one order and cursor. */
async function readProgress(page: PageOfUnits): Promise<UnitPage['progress']> {
  const query = new URLSearchParams({ limit: String(ORG_UNIT_PAGE_DEFAULT), ...page });
  const answer = await fetchUnitProgress(query.toString(), undefined, PROGRESS_WAIT_MS);
  return answer.ok
    ? Object.fromEntries(
        answer.data.items.map(({ id, enrolments, completed }) => [id, { enrolments, completed }]),
      )
    : undefined;
}

/** A page of units with how far each is. Without the second, the units are still worth showing. */
export async function readUnitPage(
  { parentId, cursor }: PageOfUnits,
  me: Me,
): Promise<ApiResult<UnitPage>> {
  const page = { ...(parentId ? { parentId } : {}), ...(cursor ? { cursor } : {}) };
  const [units, progress] = await Promise.all([
    fetchUnits(page),
    seesProgress(me) ? readProgress(page) : undefined,
  ]);
  return units.ok && progress ? { ok: true, data: { ...units.data, progress } } : units;
}
