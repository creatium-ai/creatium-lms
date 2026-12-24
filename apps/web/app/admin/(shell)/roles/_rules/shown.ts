import type { Role } from '@open-lms/contracts';
import { ROLES_IN_ORDER, rolesShown } from '../../people/_copy/roles';
import type { RoleCount } from '../_state/load';

/** The tabs: the roles that can be given, and any other that is chosen, held or not counted. */
export const tabRoles = (counts: readonly RoleCount[], chosen?: Role): Role[] =>
  rolesShown(
    (role) => role === chosen || counts.some((entry) => entry.role === role && entry.count !== 0),
  );

/** The columns of the table: the same roles, from the one that adds least. */
export function columnRoles(counts: readonly RoleCount[]): Role[] {
  const shown = tabRoles(counts);
  return ROLES_IN_ORDER.filter((role) => shown.includes(role));
}
