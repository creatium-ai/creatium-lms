import { type OwnValueRefusal } from '../own-fields/values-write.js';
import { type users } from '../schema.js';
import { type WorkRefusal } from './work-write.js';

export type PersonStatus = (typeof users.$inferSelect)['status'];

export interface RoleHeld {
  role: string;
  sources: string[];
  manualGrant?: string;
}

// The sign-in id is left out on purpose: it never leaves the database.
export interface PersonRecord {
  id: string;
  email: string;
  displayName: string | null;
  status: PersonStatus;
  hasSignedIn: boolean;
  source: string;
  createdAt: Date;
  updatedAt: Date;
  deactivatedAt: Date | null;
  roles: RoleHeld[];
}

export interface PagePosition {
  sortName: string;
  id: string;
}

export interface PeopleFilter {
  search?: string;
  status?: PersonStatus;
  /** One role, or several of which they hold at least one. */
  role?: string | readonly string[];
  /** `role` held over a unit counts too, if the caller may see that unit. */
  overUnits?: boolean;
  /** Only people without a role, across the organisation or over a unit the caller may see. */
  noRole?: boolean;
  limit: number;
  after?: PagePosition;
}

export interface PeoplePage {
  people: PersonRecord[];
  next: PagePosition | null;
}

export interface PeopleActor {
  type?: 'person';
  id: string;
  organisationId: string;
  requestId: string;
  /** The assistant the person is acting through, for the record of the change. */
  via?: 'claude' | 'chatgpt';
}

// Passed in, so this package keeps no role list. Asked only about roles read inside the change.
export interface PeoplePolicy {
  mayAct: (actorRoles: string[]) => boolean;
  mayManage: (actorRoles: string[], targetRoles: string[]) => boolean;
  mayAssign: (actorRoles: string[], role: string) => boolean;
  canManageRoles: (roles: string[]) => boolean;
  /** Never given by a file of people. */
  protectedRole: string;
  /** At least one active person who has signed in keeps one of these. */
  keptRoles: readonly string[];
}

export type Refusal =
  | 'not_found'
  | 'not_allowed'
  | 'above_actor'
  | 'role_above_actor'
  | 'role_changed'
  | 'kept_roles_changed'
  /** A deactivated person is given nothing new; what they hold can still be taken away. */
  | 'deactivated'
  | 'self'
  | 'own_admin_role'
  | 'last_holder'
  | 'email_taken'
  | 'email_fixed'
  /** It is another one than the sender saw. */
  | 'email_moved'
  | 'name_moved'
  /** The next directory sync would undo it. */
  | 'name_from_directory'
  | OwnValueRefusal
  | WorkRefusal;

export type Outcome =
  | { ok: true; person: PersonRecord }
  | {
      ok: false;
      refused: Refusal;
      /** Which of the company's own fields it is about, by id, as far as that is known. */
      ownFields?: readonly string[];
    };
