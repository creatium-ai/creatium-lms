import type { AuditEvent, AuditParty, Permission } from '@open-lms/contracts';
import { coursePath } from '../(shell)/courses/_course/model';
import { ORGANISATION_PATH } from '../(shell)/organisation/_actions/rules';
import { PEOPLE_PATH } from '../(shell)/people/_list/list-state';
import { groupHref } from '../(shell)/people/groups/_list/list-state';
import {
  isUnnamedConnection,
  SYSTEM,
  type ConnectionTimes,
} from '../(shell)/settings/audit-log/_copy/party';
import type { AdminIconName } from '../_menu/menu';

/** The small mark on a change: what it was about, and whether it took something away. */
export interface ActivityMark {
  icon: AdminIconName;
  ends: boolean;
}

// By the start of the action, so a kind of change newer than this build still gets its mark.
const ICONS: readonly (readonly [start: string, icon: AdminIconName])[] = [
  ['role.', 'shieldCheck'],
  ['unit.role_', 'shieldCheck'],
  ['group_role_mapping.', 'shieldCheck'],
  ['person.', 'person'],
  ['group.', 'users'],
  ['unit.', 'orgTree'],
  ['job_role.', 'orgTree'],
  ['enrolment', 'bookOpen'],
  ['course.', 'bookOpen'],
  ['library_item.', 'books'],
  ['question.', 'books'],
  ['lesson_file.', 'books'],
  ['learning_path.', 'books'],
  ['video_upload.', 'play'],
  ['video_captions.', 'play'],
  ['brand.', 'palette'],
];
const OTHER: AdminIconName = 'cog';

const ENDS =
  /(removed|deleted|deactivated|revoked|disconnected|detached|unassigned|unpublished|archived|refused|cancelled)$/;

export const markOf = (action: string): ActivityMark => ({
  icon: ICONS.find(([start]) => action.startsWith(start))?.[1] ?? OTHER,
  ends: ENDS.test(action),
});

interface Page {
  permission: Permission;
  href: (id: string) => string;
}

const SEE_PEOPLE: Permission = 'people.read';
const PAGES: Readonly<Record<string, Page>> = {
  person: { permission: SEE_PEOPLE, href: (id) => `${PEOPLE_PATH}/${id}` },
  group: { permission: SEE_PEOPLE, href: groupHref },
  unit: { permission: SEE_PEOPLE, href: (id) => `${ORGANISATION_PATH}?unit=${id}` },
  course: { permission: 'courses.manage', href: coursePath },
};
const HAS_PAGE: ReadonlySet<AuditParty['status']> = new Set(['active', 'invited', 'deactivated']);

/** The page of what a change was about. Null when it has none, or the reader may not open it. */
export function pageOf(
  { type, id, status }: AuditParty,
  permissions: readonly Permission[],
): string | null {
  const page = Object.hasOwn(PAGES, type) ? PAGES[type] : undefined;
  return page && HAS_PAGE.has(status) && permissions.includes(page.permission)
    ? page.href(id)
    : null;
}

/** A directory sync or a sign-in rule, with nobody behind the change. */
export const isAutomatic = ({ actor, details }: AuditEvent): boolean =>
  actor === null ? Boolean(details.mappingId) : actor.type === 'scim_token';

const STARTS: ReadonlySet<string> = new Set([
  'course.created',
  'course.published',
  'library_item.created',
]);
/** The courses and lessons an organization starts with. Nobody in it did anything for them. */
export const isStarterContent = ({ actor, action }: AuditEvent): boolean =>
  actor === null && STARTS.has(action);

/** When a directory connection with no name was made, which is how it is told from another. */
export const madeAtOf = (party: AuditParty | null, known: ConnectionTimes): string | null =>
  isUnnamedConnection(party) ? (known[party.id] ?? null) : null;

// A role that comes or goes with a sign-in group has nobody behind it, only the rule that did it.
export function actorName({ actor, details }: AuditEvent): string {
  if (!actor && details.mappingId) {
    return 'Your sign-in groups';
  }
  return actor?.name ?? (actor?.type === 'scim_token' ? 'Your directory' : SYSTEM);
}
