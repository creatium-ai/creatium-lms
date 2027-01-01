import { z } from 'zod';
import { Role, ROLES } from './access.js';
import { NO_INVISIBLE_CHARACTERS } from './groups.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';
import { PersonInvite } from './invites.js';
import { OwnValue, OwnValueChanges, OwnValuesSeen } from './own-values.js';
import { searchText } from './search-text.js';
import { WORK_CHANGES, WORK_SEEN, WorkDetails } from './work-details.js';

export const PERSON_STATUSES = ['invited', 'active', 'deactivated'] as const;
export const PersonStatus = z.enum(PERSON_STATUSES);
export type PersonStatus = z.infer<typeof PersonStatus>;

export const PEOPLE_LIMITS = {
  displayName: 200,
  email: 254,
  search: 100,
  pageSize: 100,
  defaultPageSize: 50,
  cursor: 2048,
} as const;

// The database cannot store a NUL, and nobody means a line break in a name.
const NO_CONTROL_CHARACTERS = /^[^\p{Cc}]*$/u;

const text = (max: number, typed = z.string()) =>
  typed.trim().min(1).max(max).regex(NO_CONTROL_CHARACTERS, 'Control characters are not allowed');

// Direction overrides and isolates turn the text around a name, and nobody can see them. Marks and
// joiners stay: names are written with them.
const DIRECTION_OVERRIDES = /[\u202A-\u202E\u2066-\u2069]/g;
export const withoutTurnedText = (text: string): string => text.replace(DIRECTION_OVERRIDES, '');

// An overwrite keeps it a plain string with its limits in the API's document, and runs before them.
const DisplayName = text(PEOPLE_LIMITS.displayName, z.string().overwrite(withoutTurnedText));
const Email = z.string().trim().toLowerCase().max(PEOPLE_LIMITS.email).pipe(z.email());
// Any id Postgres can hold, in lower case so the same person is the same id however it was typed.
const PersonId = z.guid().toLowerCase();

export const PersonParams = z.object({ id: PersonId });
export type PersonParams = z.infer<typeof PersonParams>;

export const PersonRoleParams = z.object({ id: PersonId, role: Role });
export type PersonRoleParams = z.infer<typeof PersonRoleParams>;

export const PersonReadQuery = z.object({ roleReview: z.literal('true').optional() });
export const RemovePersonRoleQuery = z.object({ grant: z.guid().optional() });
export const PERSON_ROLE_CHANGED = 'query.grant';
export const ADMIN_GRANTS_CHANGED = 'body.adminGrantReview';
export const AdminGrantReview = z.object({
  admin: z.guid().nullable(),
  itAdmin: z.guid().nullable(),
});
export const RemoveAdminGrantsBody = z.object({ adminGrantReview: AdminGrantReview });

export const NewPersonBody = z.strictObject({
  email: Email,
  displayName: DisplayName.refine(canBeSeen, NOT_SEEN),
});
export type NewPersonBody = z.infer<typeof NewPersonBody>;

export const PersonChangesBody = z
  .strictObject({
    email: Email.optional(),
    displayName: DisplayName.optional(),
    /** Values of the company's own fields. A field that is left out keeps what it has. */
    ownFields: OwnValueChanges.optional(),
    ...WORK_CHANGES,
    /** What the sender saw. A change is refused (409) when someone else gave another since. */
    was: z
      .strictObject({
        email: z.string().trim().toLowerCase().optional(),
        displayName: z.string().nullable().optional(),
        ownFields: OwnValuesSeen.optional(),
        ...WORK_SEEN,
      })
      .optional(),
  })
  .refine(
    ({ was: _was, ...changes }) => Object.values(changes).some((value) => value !== undefined),
    'Give something to change',
  );
export type PersonChangesBody = z.infer<typeof PersonChangesBody>;

/** What a person may change about themselves. Strict, so an id, an email or a role is refused. */
export const MyNameBody = z.strictObject({
  // Their own name is refused instead, so they are told.
  displayName: text(PEOPLE_LIMITS.displayName).regex(
    NO_INVISIBLE_CHARACTERS,
    'Invisible characters are not allowed',
  ),
});
export type MyNameBody = z.infer<typeof MyNameBody>;

export const MyName = z.object({
  displayName: z.string().nullable(),
  /** False when a directory gives the name: the next sync would undo a change made here. */
  canChange: z.boolean(),
});
export type MyName = z.infer<typeof MyName>;

/** In a people list's role filter: people without a role, across the organisation or over a unit the caller may see. */
export const NO_ROLE = 'none';
/** The same filter's value for everyone who holds one of `ADMIN_ROLES`. */
export const ANY_ADMIN = 'any_admin';
/** The same filter's value for managers of everything and of any unit the caller may see. */
export const ANY_MANAGER = 'any_manager';
export const PEOPLE_ROLE_FILTERS = [...ROLES, ANY_ADMIN, ANY_MANAGER, NO_ROLE] as const;
export const PeopleRoleFilter = z.enum(PEOPLE_ROLE_FILTERS);
export type PeopleRoleFilter = z.infer<typeof PeopleRoleFilter>;

export const PeopleQuery = z.object({
  q: searchText(PEOPLE_LIMITS.search).optional(),
  status: PersonStatus.optional(),
  role: PeopleRoleFilter.optional(),
  roleReview: z.literal('true').optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(PEOPLE_LIMITS.pageSize)
    .default(PEOPLE_LIMITS.defaultPageSize),
  cursor: z.string().min(1).max(PEOPLE_LIMITS.cursor).optional(),
});
export type PeopleQuery = z.infer<typeof PeopleQuery>;

export const PersonRole = z.object({
  role: z.string(),
  sources: z.array(z.string()),
  /** The individual manual grant shown to a role manager for review. */
  manualGrant: z.guid().optional(),
});
export type PersonRole = z.infer<typeof PersonRole>;

export const PersonLearning = z.object({
  /** Published courses the person is enrolled in now. */
  given: z.number().int().min(0),
  /** How many of those they completed. */
  done: z.number().int().min(0),
  /** How many of them they opened and have not completed. An older API leaves it out. */
  inProgress: z.number().int().min(0).optional(),
  /**
   * When they last opened a course, made progress or confirmed they were done; up to an hour
   * behind. Null when they never have. Signing in does not count.
   */
  lastActiveAt: z.iso.datetime().nullable(),
});
export type PersonLearning = z.infer<typeof PersonLearning>;

/** The units a person is in that the caller may see, by name. `items` holds the first few. */
export const PersonTeams = z.object({
  items: z.array(z.object({ id: z.guid(), name: z.string() })),
  total: z.number().int().min(0),
});
export type PersonTeams = z.infer<typeof PersonTeams>;

export const Person = z.object({
  id: z.guid(),
  email: z.string(),
  displayName: z.string().nullable(),
  status: PersonStatus,
  hasSignedIn: z.boolean(),
  source: z.string(),
  roles: z.array(PersonRole),
  /** Both organization-wide manual Admin grants, only on an authorized review. */
  adminGrantReview: AdminGrantReview.optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deactivatedAt: z.iso.datetime().nullable(),
  /** Null for everyone who is not waiting on an invite link. */
  invite: PersonInvite.nullable(),
  /**
   * How this person is doing, where one person is read. Null when the caller may not see it; left
   * out of the answer to a change, and by an older API.
   */
  learning: PersonLearning.nullable().optional(),
  /** Where one person is read. Left out of the answer to a change, and by an older API. */
  teams: PersonTeams.optional(),
  /**
   * What they have in the company's own fields, where one person is read or changed. Left out when
   * there is no field the caller may see, and by an older API.
   */
  ownFields: z.array(OwnValue).optional(),
  /**
   * Who they report to and since when they work here, where one person is read or changed. Left out
   * for who may not change people, and by an older API.
   */
  work: WorkDetails.optional(),
});
export type Person = z.infer<typeof Person>;

/**
 * How the sign-in server stands with someone just given a role that needs a one-time code.
 * `asked`: it asks them for one. The others name what is left to do by hand: `check_device`, their
 * account comes in through a school's sign-in, so their device is checked before anything is
 * turned on; `no_account`, there is no account yet; `unconfirmed`, the server did not say it was done.
 */
export const SIGN_IN_CODE_STATES = ['asked', 'check_device', 'no_account', 'unconfirmed'] as const;
export const SignInCode = z.object({
  state: z.enum(SIGN_IN_CODE_STATES),
  /** The sign-in server's own role that makes it ask, as whoever finishes by hand looks for it. */
  serverRole: z.string(),
});
export type SignInCode = z.infer<typeof SignInCode>;

/**
 * A person just given a role. `signInCode` is there only for a role that needs a code, on an
 * install that manages its sign-in accounts.
 */
export const PersonRoleGiven = Person.extend({ signInCode: SignInCode.optional() });
export type PersonRoleGiven = z.infer<typeof PersonRoleGiven>;

/** A role a person holds over one unit and everything below it, with every source that gave it. */
export const PersonUnitRole = z.object({
  orgUnitId: z.guid(),
  unitName: z.string(),
  role: z.string(),
  sources: z.array(z.string()),
});
export type PersonUnitRole = z.infer<typeof PersonUnitRole>;

export const PersonUnitRoleList = z.object({
  items: z.array(PersonUnitRole),
  /** The person holds more than the list shows. */
  more: z.boolean(),
});
export type PersonUnitRoleList = z.infer<typeof PersonUnitRoleList>;

/** A role a person holds over units, with those units as `PersonTeams` gives them. */
export const RoleOverTeams = PersonTeams.extend({ role: z.string() });
export type RoleOverTeams = z.infer<typeof RoleOverTeams>;

/** A person as the list shows them. */
export const ListedPerson = Person.extend({
  teams: PersonTeams,
  /** Roles over units, which `roles` leaves out. A role over units the caller may not see is not told. */
  unitRoles: z.array(RoleOverTeams),
  /** Null when the caller may not see how this person is doing. */
  learning: PersonLearning.nullable(),
});
export type ListedPerson = z.infer<typeof ListedPerson>;

export const PeoplePage = z.object({
  items: z.array(ListedPerson),
  nextCursor: z.string().nullable(),
});
export type PeoplePage = z.infer<typeof PeoplePage>;
