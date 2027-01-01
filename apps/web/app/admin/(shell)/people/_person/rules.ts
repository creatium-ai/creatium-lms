import {
  NO_LONGER_GIVEN,
  permissionsOf,
  type OwnValue,
  type Permission,
  type Person,
  type Role,
} from '@open-lms/contracts';
import { BY_HAND } from '../_copy/roles';

/** The signed-in person, as far as these rules care: who they are and what `/me` says they may do. */
export interface Viewer {
  id: string;
  permissions: readonly Permission[];
}

/** What a person gets in one of the company's own fields. Null takes it away. */
export interface GivenValue {
  id: string;
  value: OwnValue['value'] | null;
}

export interface PersonEdit {
  displayName?: string;
  email?: string;
  ownFields?: GivenValue[];
  directManagerId?: string | null;
  startDate?: string | null;
  /** What the page showed of them. */
  was?: Omit<PersonEdit, 'displayName' | 'was'> & { displayName?: string | null };
}

export type PersonAction =
  | { kind: 'edit'; changes: PersonEdit }
  | { kind: 'deactivate' }
  | { kind: 'reactivate' }
  | { kind: 'give_role'; role: Role }
  /** The Roles directory removes the current role. A reviewed Person dialog needs its grant. */
  | {
      kind: 'remove_role';
      role: Role;
      mode: 'current' | 'reviewed';
      grant?: string;
      adminGrantReview?: Person['adminGrantReview'];
    };

export type Reason =
  | 'permission_lost'
  | 'above_you'
  | 'yourself'
  | 'role_above_you'
  | 'role_changed'
  | 'admin_review_needed'
  | 'own_admin_role'
  | 'not_allowed'
  | 'last_it_admin'
  | 'email_taken'
  | 'email_fixed'
  /** Someone else changed it since the page showed it. */
  | 'email_moved'
  | 'name_moved'
  | 'own_moved'
  /** Somebody has the same, in a field where no two people can. */
  | 'own_taken'
  | 'own_choice_gone'
  | 'own_field_gone'
  | 'manager_self'
  | 'manager_loop'
  | 'manager_gone'
  | 'deactivated'
  | 'conflict';

const MANAGE_PEOPLE: Permission = 'people.manage';
const MANAGE_ROLES: Permission = 'roles.manage';
const NEEDS: Readonly<Record<PersonAction['kind'], Permission>> = {
  edit: MANAGE_PEOPLE,
  deactivate: MANAGE_PEOPLE,
  reactivate: MANAGE_PEOPLE,
  give_role: MANAGE_ROLES,
  remove_role: MANAGE_ROLES,
};

const holds = (viewer: Viewer, wanted: readonly Permission[]): boolean =>
  wanted.every((permission) => viewer.permissions.includes(permission));
const roleNames = (person: Person): string[] => person.roles.map((role) => role.role);
const mayDoMore = (viewer: Viewer, person: Person): boolean =>
  !holds(viewer, permissionsOf(roleNames(person)));
const isRoleAction = (action: PersonAction): action is Extract<PersonAction, { role: Role }> =>
  action.kind === 'give_role' || action.kind === 'remove_role';

/**
 * The API answers every "you may not" with one code. The reason is worked out here, from a fresh
 * read of the viewer and the person, in the order the API checks. When nothing explains it the
 * answer is the plain "not allowed": never a guess.
 */
export function whyForbidden(action: PersonAction, viewer: Viewer, target: Person): Reason {
  if (!holds(viewer, [NEEDS[action.kind]])) {
    return 'permission_lost';
  }
  if (mayDoMore(viewer, target)) {
    return 'above_you';
  }
  if (action.kind === 'deactivate' && target.id === viewer.id) {
    return 'yourself';
  }
  if (isRoleAction(action) && !holds(viewer, permissionsOf([action.role]))) {
    return 'role_above_you';
  }
  return action.kind === 'remove_role' && target.id === viewer.id
    ? 'own_admin_role'
    : 'not_allowed';
}

/** A deactivated person is given nothing new; what they hold can still be taken away. */
export const cannotBeGiven = (person: Pick<Person, 'status'>): boolean =>
  person.status === 'deactivated';

/** The same for "the data does not allow it" (409). */
export function whyConflict(action: PersonAction, target: Person): Reason {
  if (action.kind === 'deactivate' || action.kind === 'remove_role') {
    return 'last_it_admin';
  }
  if (action.kind === 'give_role' && cannotBeGiven(target)) {
    return 'deactivated';
  }
  if (action.kind === 'edit' && action.changes.email !== undefined) {
    return target.hasSignedIn ? 'email_fixed' : 'email_taken';
  }
  return 'conflict';
}

export interface Abilities {
  canEdit: boolean;
  canSetStatus: boolean;
  canManageRoles: boolean;
  canDownloadData: boolean;
  deactivateBlocked: 'yourself' | null;
  /** Set when the viewer could change people but not this one. */
  locked: 'above_you' | null;
}

/**
 * What to offer before any click. It only hides what is certain to be refused; the API still
 * decides, and every action handles being refused.
 */
export function abilitiesFor(viewer: Viewer, target: Person): Abilities {
  const people = holds(viewer, [MANAGE_PEOPLE]);
  const roles = holds(viewer, [MANAGE_ROLES]);
  const locked = (people || roles) && mayDoMore(viewer, target);
  const onPerson = people && !locked;
  return {
    canEdit: onPerson,
    canSetStatus: onPerson,
    canManageRoles: roles && !locked,
    canDownloadData: onPerson,
    deactivateBlocked: onPerson && target.id === viewer.id ? 'yourself' : null,
    locked: locked ? 'above_you' : null,
  };
}

/** Still to sign in for the first time: the only people an invite goes to. */
export const isWaiting = (person: Pick<Person, 'status' | 'hasSignedIn'>): boolean =>
  person.status === 'invited' && !person.hasSignedIn;

/**
 * Whether to offer sending a person's invite, sending it again or cancelling it. One answer for
 * their row in the list and for their own page, so neither offers what the API refuses the other.
 */
export const canChangeInvite = (viewer: Viewer, target: Person): boolean =>
  isWaiting(target) && abilitiesFor(viewer, target).canSetStatus;

export type RoleBlock =
  'role_above_you' | 'not_by_hand' | 'own_last_manager' | 'deactivated' | 'no_longer_given';

const sourcesOf = (person: Person, role: string): readonly string[] =>
  person.roles.find((held) => held.role === role)?.sources ?? [];

/** True when taking the role given by hand away would leave the viewer unable to manage roles. */
function isOwnLastManagerRole(viewer: Viewer, target: Person, role: Role): boolean {
  const staysHeld = sourcesOf(target, role).some((source) => source !== BY_HAND);
  const left = roleNames(target).filter((name) => name !== role || staysHeld);
  return target.id === viewer.id && !permissionsOf(left).includes(MANAGE_ROLES);
}

/** Why a role the person does not hold cannot be given. An auditor just removed is still shown. */
function whyNotGiven(target: Person, role: Role): RoleBlock | null {
  if (cannotBeGiven(target)) {
    return 'deactivated';
  }
  return role === NO_LONGER_GIVEN ? 'no_longer_given' : null;
}

/**
 * Why one role's switch, or its Remove, is off for this viewer and person; null when it can be
 * used. In the order the API checks; the last admin is left to the API, which alone can count.
 */
export function roleBlocked(viewer: Viewer, target: Person, role: Role): RoleBlock | null {
  if (!holds(viewer, permissionsOf([role]))) {
    return 'role_above_you';
  }
  const sources = sourcesOf(target, role);
  if (sources.length === 0) {
    return whyNotGiven(target, role);
  }
  if (!sources.includes(BY_HAND)) {
    return 'not_by_hand';
  }
  return isOwnLastManagerRole(viewer, target, role) ? 'own_last_manager' : null;
}
