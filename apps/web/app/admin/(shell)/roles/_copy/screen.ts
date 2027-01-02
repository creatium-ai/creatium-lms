import { AUDIT_LIMITS, NO_ROLE, type Role } from '@open-lms/contracts';
import type { FileProblem } from '../../../_ui/useFileExport';
import { ROLE_BLOCK_COPY } from '../../people/_copy/reasons';
import { roleLabel } from '../../people/_copy/roles';
import type { HolderBlock } from '../_rules/holders';
import type { RoleChoice } from '../_state/address';
import type { RoleCount } from '../_state/load';

export const EYEBROW = 'Roles';
export const TITLE = 'Roles';
export const DESCRIPTION = 'What each person can see and do.';
export const EXPORT = 'Export all roles (CSV)';
const EXPORT_FAILED = 'Could not download the role report. Try again.';
export const EXPORT_PROBLEMS: Record<FileProblem, string> = {
  too_broad: `The report exceeds the limit of ${AUDIT_LIMITS.exportRows.toLocaleString('en-US')} role assignments. Choose a role on this page to see who has it.`,
  refused: 'You no longer have permission to export roles.',
  gone: EXPORT_FAILED,
  failed: EXPORT_FAILED,
};
export const TABLE_TITLE = 'Who can do what';
export const PICK_ROLE = 'Roles';
export const GIVE_THIS = 'Give this role';
export const WHO_HAS_IT = 'Who has it';
export const WHAT_THEY_CAN = 'What they can do';
export const UNITS_TITLE = 'Managers over a unit';
/** Said before the role is given: it reaches further than managing one unit does. */
export const EVERYONE_NOTE = 'They will see everyone’s progress. For one team only, use';
export const EVERYONE_NOTE_END = 'below.';
export const UNITS_DESCRIPTION =
  'A manager over a unit sees the people of that unit and every unit below it, and how they are doing.';

/** The table and where roles come from, a click away. */
export const MORE_TITLE = 'More about roles';
export const SCOPE_TITLE = 'Scope';
/** Where a role can apply, from widest to narrowest. */
export const SCOPE_CHAIN = ['Whole organization', 'Division', 'Team'] as const;
export const SCOPE_TEXT =
  'Every role applies across the whole organization. Manager can also be given over one division or team, and then covers every unit below it.';
export const SOURCES_TITLE = 'Roles come from';
export const SOURCES = ['By hand', 'Directory sync', 'Sign-in groups', 'First setup'] as const;
export const SOURCES_TEXT =
  'Roles given by hand are changed here. Roles from your directory sync or a sign-in group are changed there.';

/** Whoever has none of the roles. It is not a role anyone gives. */
export const LEARNER = 'Learner';

/** What a screen reader hears after the number under a role. */
export const countUnit = (count: number | string): string => (count === 1 ? 'person' : 'people');

type Counted = Pick<RoleCount, 'count' | 'more'>;

/** The number beside a role; "100+" when there are more than one page could count. */
export function tabCount(entry: Counted | undefined): number | string | undefined {
  if (!entry || entry.count === null) {
    return undefined;
  }
  return entry.more ? `${entry.count}+` : entry.count;
}

/** How many hold a role, on its card; empty when they could not be counted. */
export function countText(entry: Counted | undefined): string {
  const count = tabCount(entry);
  if (count === 0) {
    return 'No one yet';
  }
  return count === undefined ? '' : `${count} ${countUnit(count)}`;
}

/** What a role is for, in one line under its name. */
const LINES: Readonly<Partial<Record<Role, string>>> = {
  admin: 'Runs the whole LMS: people, courses and settings.',
  author: 'Makes and publishes courses.',
  manager: 'Sees how everyone is doing, or only their own teams.',
  auditor: 'Reads people, progress and the audit log. Changes nothing.',
};
const LEARNER_LINE = 'Takes the courses they are given.';

export const nameOfRole = (role: RoleChoice): string =>
  role === NO_ROLE ? LEARNER : roleLabel(role);
export const lineOfRole = (role: RoleChoice): string =>
  role === NO_ROLE ? LEARNER_LINE : (LINES[role] ?? '');
export const allowedLabel = (role: RoleChoice): string => `What ${nameOfRole(role)} may do`;
export const holdersCaption = (role: RoleChoice): string =>
  role === NO_ROLE ? 'People with no role' : `People with the ${roleLabel(role)} role`;
export const noHolders = (role: RoleChoice): string =>
  role === NO_ROLE ? 'Everyone has a role.' : `No one has the ${roleLabel(role)} role yet.`;
export const MANAGER_OF = 'Manager of';
export const ALSO_MANAGER_OF = 'Also manager of';
export const andMore = (count: number): string => ` and ${count} more`;
export const giveLabel = (role: Role): string => `Give the ${roleLabel(role)} role`;
export const removeLabel = (role: Role, name: string): string =>
  `Remove the ${roleLabel(role)} role from ${name}`;
export const goneCopy = (name: string): string =>
  `${name} no longer exists here, so nothing was changed.`;
export const RECOVERED = 'That page link no longer works, so this is the first page.';
export const PAST_END = 'This page is past the end of the list.';
export const HOLDERS_REGION = 'Role holders';
export const HOLDER_PAGES = 'Pages of role holders';
/** How many this page shows. The API gives no total, so none is claimed. */
export const pageCount = (count: number): string =>
  count === 1 ? '1 person on this page' : `${count} people on this page`;

/** Why an action is not offered, shown next to it. */
export const BLOCK_COPY: Readonly<Record<HolderBlock, string>> = {
  no_permission: 'You can see roles, but not change them.',
  above_you: 'This person can do more than you, so you cannot change their roles.',
  already_held: 'This person already has this role.',
  ...ROLE_BLOCK_COPY,
};

export const confirmTitle = (role: Role, name: string): string =>
  `Give ${name} the ${roleLabel(role)} role?`;
export const CONFIRM_GIVE = 'Give role';
