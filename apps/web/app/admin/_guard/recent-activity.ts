import 'server-only';
import { fetchRecentEvents } from '../../_api/audit-events';
import type { Me } from '../../_api/me';
import { connectionTimesOf } from '../(shell)/settings/audit-log/_state/connections';
import { toActivity, type ActivityResult } from '../_ui/activity';
import { isStarterContent } from '../_ui/activity-view';

const ROWS = 5;
/** Enough to find the changes people made beneath the content a new organization starts with. */
const LOOKED_AT = 50;

async function load(permissions: Me['permissions']): Promise<ActivityResult> {
  const result = await fetchRecentEvents(LOOKED_AT);
  if (!result.ok) {
    return { kind: 'failed' };
  }
  const items = result.data.items.filter((event) => !isStarterContent(event)).slice(0, ROWS);
  const known = await connectionTimesOf(items);
  return { kind: 'ok', rows: items.map((event) => toActivity(event, permissions, known)) };
}

/**
 * The newest changes for Home, or null for a person who may not read the audit log: the API is
 * not asked. Not awaited by the page, so a slow log never holds Home back.
 */
export const recentActivityFor = (me: Me): Promise<ActivityResult> | null =>
  me.permissions.includes('audit.read') ? load(me.permissions) : null;
