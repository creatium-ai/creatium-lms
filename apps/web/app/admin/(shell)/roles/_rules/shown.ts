import { NO_ROLE, type Role } from '@open-lms/contracts';
import { isGiven, ROLES_IN_ORDER, rolesShown } from '../../people/_copy/roles';
import { MATRIX, type Level, type MatrixRow } from '../_copy/matrix';
import type { RoleChoice } from '../_state/address';
import type { RoleCount } from '../_state/load';

const heldOrChosen = (counts: readonly RoleCount[], chosen?: RoleChoice): Role[] =>
  rolesShown(
    (role) => role === chosen || counts.some((entry) => entry.role === role && entry.count !== 0),
  );

/** What there is to pick: the roles that can be given, the learners, and any other role in use. */
export function roleChoices(counts: readonly RoleCount[], chosen?: RoleChoice): RoleChoice[] {
  const roles = heldOrChosen(counts, chosen);
  return [...roles.filter(isGiven), NO_ROLE, ...roles.filter((role) => !isGiven(role))];
}

/** The columns of the table: the same roles, from the one that adds least. */
export function columnRoles(counts: readonly RoleCount[]): Role[] {
  const shown = heldOrChosen(counts);
  return ROLES_IN_ORDER.filter((role) => shown.includes(role));
}

function levelOf({ everyone, cells }: MatrixRow, role: RoleChoice): Level {
  if (role === NO_ROLE) {
    return everyone ? 'all' : 'none';
  }
  return cells[role];
}

/** What whoever holds the role can do, in the order of the table. */
export const allowedTo = (role: RoleChoice): { label: string; level: Level }[] =>
  MATRIX.map((row) => ({ label: row.label, level: levelOf(row, role) })).filter(
    ({ level }) => level !== 'none',
  );
