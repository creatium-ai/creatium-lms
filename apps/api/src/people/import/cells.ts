import {
  ADMIN_ROLES,
  NewPersonBody,
  ROLES,
  type ImportReason,
  type Role,
} from '@open-lms/contracts';
import { type OwnValuesOfMany, type PersonHere } from '@open-lms/db';
import { type ImportLine } from './lines.js';
import { type OwnCells } from './own-cells.js';
import { type FindTeam } from './teams.js';
import { type WorkCells } from './work-cells.js';

/** What the lines are held against. */
export interface Known {
  /** Who is here, by email and by their name in a sync. */
  here: ReadonlyMap<string, PersonHere>;
  /**
   * Those of them whom an earlier line is about. Someone can be named twice without the same email
   * twice: once by their name in a sync.
   */
  seen: Set<string>;
  findTeam: FindTeam;
  mayGive: (role: Role) => boolean;
  /** Whether the caller may change someone who holds these roles. */
  mayChange: (roles: string[]) => boolean;
  ownCells: (line: ImportLine) => OwnCells;
  workCells: (line: ImportLine) => WorkCells;
  /** The own fields of the file where no two people can have the same. */
  unique: ReadonlySet<string>;
  /** What those of these lines who are here have in the own fields of the file. */
  ownValues: OwnValuesOfMany;
}

/** What the cells of a line ask for. Nothing, for a cell that is empty. */
export interface Cells {
  displayName: string | null;
  role?: Role;
  unitId?: string;
}

const DisplayName = NewPersonBody.shape.displayName;
const NO_ROLE = ['', 'learner'];
// The names the API uses, and those the admin pages show for them.
const ROLE_NAMES: ReadonlyMap<string, Role> = new Map<string, Role>([
  ...ROLES.map((role) => [role, role] as const),
  ['it admin', 'it_admin'],
  ['creator', 'author'],
]);

type Read<T> = { is: T } | ImportReason;

function readName(typed: string, before?: string | null): Read<string | null> {
  // A name typed by hand and one from a sync can write the same letter in two ways.
  const current = before?.normalize('NFC');
  if (typed === '' || typed.normalize('NFC') === current) {
    return { is: null };
  }
  const name = DisplayName.safeParse(typed);
  if (!name.success) {
    return 'invalid_name';
  }
  return { is: name.data.normalize('NFC') === current ? null : name.data };
}

export const isAdmin = (role: string): boolean => (ADMIN_ROLES as readonly string[]).includes(role);
// The pages show both admin roles as one, so a file cannot be expected to tell them apart.
const holds = (held: readonly string[], role: Role): boolean =>
  held.includes(role) || (isAdmin(role) && held.some(isAdmin));

function readRole(typed: string, held: readonly string[], { mayGive }: Known) {
  const name = typed.toLowerCase();
  const role = ROLE_NAMES.get(name);
  if (NO_ROLE.includes(name) || (role && holds(held, role))) {
    return { is: undefined };
  }
  if (!role) {
    return 'unknown_role';
  }
  return mayGive(role) ? { is: role } : 'role_not_allowed';
}

function readTeam(typed: string, { findTeam }: Known): Read<string | undefined> {
  if (typed === '') {
    return { is: undefined };
  }
  const team = findTeam(typed);
  return typeof team === 'string' ? team : { is: team.id };
}

/** What a line asks for, or the first thing in it that cannot be used. A name or role already held is not a change. */
export function readCells(
  { cells }: ImportLine,
  known: Known,
  before?: Pick<PersonHere, 'displayName' | 'roles'>,
): Cells | ImportReason {
  const name = readName(cells.name, before?.displayName);
  const role: Read<Role | undefined> = readRole(cells.role, before?.roles ?? [], known);
  const unit = readTeam(cells.team, known);
  if (typeof name === 'string') {
    return name;
  }
  if (typeof role === 'string') {
    return role;
  }
  if (typeof unit === 'string') {
    return unit;
  }
  return { displayName: name.is, role: role.is, unitId: unit.is };
}
