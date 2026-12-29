import 'server-only';
import type { AuditEvent } from '@open-lms/contracts';
import { fetchRecentEvents } from '../../_api/audit-events';
import type { Me } from '../../_api/me';
import { connectionTimesOf } from '../(shell)/settings/audit-log/_state/connections';
import { toActivity, type ActivityResult } from '../_ui/activity';
import { isStarterContent } from '../_ui/activity-view';

const ROWS = 5;
const PAGE_SIZE = 50;
const MAX_PAGES = 10;

async function load(permissions: Me['permissions']): Promise<ActivityResult> {
  const items: AuditEvent[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  // A batch of ready-made lessons can fill entire pages of the log.
  for (let page = 0; page < MAX_PAGES && items.length < ROWS; page += 1) {
    const result = await fetchRecentEvents({ limit: PAGE_SIZE, cursor });
    if (!result.ok) {
      if (items.length === 0) {
        return { kind: 'failed' };
      }
      break;
    }
    const visible = result.data.items.filter((event) => !isStarterContent(event));
    items.push(...visible.slice(0, ROWS - items.length));
    const next = result.data.nextCursor;
    if (!next || seen.has(next)) {
      break;
    }
    seen.add(next);
    cursor = next;
  }
  const known = await connectionTimesOf(items);
  return { kind: 'ok', rows: items.map((event) => toActivity(event, permissions, known)) };
}

/**
 * The newest changes for Home, or null for a person who may not read the audit log: the API is
 * not asked. Not awaited by the page, so a slow log never holds Home back.
 */
export const recentActivityFor = (me: Me): Promise<ActivityResult> | null =>
  me.permissions.includes('audit.read') ? load(me.permissions) : null;
