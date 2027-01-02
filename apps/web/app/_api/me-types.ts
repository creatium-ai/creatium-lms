import type { AdminNeedsCode, Permission, Role, UnitPermission } from '@open-lms/contracts';

/** The signed-in person, holding only the role and permission names this build knows. */
export interface Me {
  id: string;
  organisationId: string;
  email: string;
  displayName: string | null;
  roles: Role[];
  permissions: Permission[];
  /** Roles held over one unit and everything below it. Left out when there are none. */
  unitRoles?: UnitRoleHeld[];
  /** Set when an admin role is held but left out: this sign-in did not prove a one-time code. */
  adminNeedsCode?: AdminNeedsCode;
  /** Set when the account has, or may make, more than this one LMS. */
  manyLms?: true;
  hasCatalog?: true;
  /** Community is on in this LMS. */
  hasCommunity?: true;
  catalogCheckFailed?: true;
  /** Set for somebody who came from another LMS: the one course they can open. */
  onlyCourse?: string;
}

/** A role over one unit, with only the permissions this build knows a unit role can give. */
export interface UnitRoleHeld {
  orgUnitId: string;
  role: string;
  permissions: UnitPermission[];
}

export type MeResult =
  | { kind: 'ok'; me: Me }
  | { kind: 'signed_out' }
  | { kind: 'not_registered' }
  | { kind: 'email_not_verified' }
  | { kind: 'deactivated' }
  | { kind: 'company_closed' }
  | { kind: 'company_changed' }
  /** Only for a request that carries an invite. */
  | { kind: 'invite_not_accepted' }
  | { kind: 'company_people_limit'; limit: number }
  | { kind: 'forbidden' }
  | { kind: 'unavailable'; reason: 'auth' | 'network' }
  | { kind: 'error'; requestId: string | null }
  | { kind: 'not_configured'; reference: string };
