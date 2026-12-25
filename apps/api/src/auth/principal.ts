import {
  needsCode,
  permissionsOf,
  unitPermissionsOf,
  type AdminNeedsCode,
  type McpToolGroup,
  type Permission,
  type UnitRoleHeld,
} from '@open-lms/contracts';
import {
  findPersonBySubject,
  findPersonForSignIn,
  findPersonOfPausedCompany,
  getMcpSettings,
  linkPersonToSubject,
  markSignedIn,
  type Database,
  type FirstSignIn,
  type SignedInPerson,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { silentLog, type Log } from '../http/request-context.js';
import { checkInvite, checkPage, whichOrganisation, type Asked } from './asked.js';
import { forAssistant, reachOf, tiesOf, type Reach } from './reach.js';
import { adminMfaRequired } from './settings.js';
import { keepSignIn } from './signed-in-at.js';
import { cannotTell, type TiedTo } from './tied-to.js';
import { type TokenClaims } from './token.js';

/** The person behind a request, with what they may do across their organisation. */
export interface Principal {
  id: string;
  organisationId: string;
  email: string;
  displayName: string | null;
  roles: string[];
  permissions: Permission[];
  /** Roles held over one unit and what is below it. Left out when there are none. */
  unitRoles?: UnitRoleHeld[];
  /** Set when an admin role is held but left out: this sign-in did not prove a one-time code. */
  adminNeedsCode?: AdminNeedsCode;
  /** Set when the same sign-in account is a person in another organisation they may open. Never answered. */
  elsewhere?: true;
  /**
   * For an AI assistant: a role from a sign-in group is left out, as the person did not sign in and
   * open this LMS in a browser in the last day, or nobody can tell.
   */
  rolesNeedSignIn?: true;
  /** For an AI assistant: the groups of tools the organisation turned off. Never answered. */
  toolsOff?: readonly McpToolGroup[];
  /** Set when an AI assistant is calling for the person. Never answered. */
  assistant?: ActingAssistant;
}

export interface ActingAssistant {
  client: 'claude' | 'chatgpt';
  /** The person agreed to changes, and their organisation and this installation allow them. */
  mayWrite: boolean;
}

// A stored role that cannot be held over a unit gives nothing there, so it is not carried.
function heldOverUnits(person: SignedInPerson): UnitRoleHeld[] {
  return (person.unitRoles ?? []).flatMap(({ role, orgUnitId }) => {
    const permissions = unitPermissionsOf(role);
    return permissions.length > 0 ? [{ orgUnitId, role, permissions }] : [];
  });
}

type FindPerson = (db: Database, claims: TokenClaims) => Promise<SignedInPerson | undefined>;

/** How one sign-in finds its person: how far it goes, and the lookup for that. */
interface Way {
  reach: Reach;
  find: FindPerson;
}

// An assistant is never sent group names, so its token cannot say which mapped roles to keep.
const asStored = (reach: Reach): Way => ({
  reach,
  find: (db, claims) => findPersonBySubject(db, claims.subject, forAssistant(reach)),
});

async function findOrLink(
  db: Database,
  claims: TokenClaims,
  { reach, find }: Way,
  log: Log,
): Promise<SignedInPerson | undefined> {
  const known = await find(db, claims);
  if (known || !claims.email || !claims.emailVerified) {
    return known;
  }
  // Another request can link this sign-in first; the database then refuses ours, and theirs stands.
  const { subject, email, name } = claims;
  const first: FirstSignIn = { subject, email, name, ...tiesOf(reach) };
  const failure = await linkPersonToSubject(db, first, (accepted) =>
    log({ level: 'info', msg: 'invite accepted', ...accepted }),
  ).then(
    () => undefined,
    (err: unknown) => err,
  );
  const linked = await find(db, claims);
  if (!linked && failure !== undefined) {
    throw failure;
  }
  return linked;
}

const NO_ACCOUNT = 'No account matches this sign-in. Ask an administrator to add you.';

// The caller hears little; the log line says which of the reasons it was, by subject, never email.
function turnedAway(claims: TokenClaims): ApiError {
  const why = (reason: string): ErrorOptions => ({
    cause: new Error(`no account for subject ${claims.subject}: ${reason}`),
  });
  if (!claims.email) {
    return new ApiError('not_registered', NO_ACCOUNT, undefined, why('the token has no email'));
  }
  if (!claims.emailVerified) {
    return new ApiError(
      'email_not_verified',
      'Your email address is not verified yet. Verify it, then sign in again.',
      undefined,
      why('the email in the token is not verified'),
    );
  }
  return new ApiError(
    'not_registered',
    NO_ACCOUNT,
    undefined,
    why('nobody this sign-in may open an LMS as, and no single person waiting with the email'),
  );
}

async function principalFor(
  db: Database,
  claims: TokenClaims,
  way: Way,
  log: Log = silentLog,
): Promise<Principal> {
  const person = await findOrLink(db, claims, way, log);
  if (!person) {
    throw turnedAway(claims);
  }
  if (person.status === 'deactivated') {
    throw new ApiError('deactivated', 'This account is deactivated');
  }
  if (person.status === 'invited') {
    await markSignedIn(db, person.id);
  }
  return keepSignIn(principalOf(person, claims), claims, way.reach === 'every');
}

function principalOf(person: SignedInPerson, claims: TokenClaims): Principal {
  const { status: _status, unitRoles: _rows, ...rest } = person;
  // Keep any independently assigned roles, even on a password-only admin session.
  const roles =
    adminMfaRequired(process.env) && !claims.otpVerified
      ? person.roles.filter((role) => !needsCode(role))
      : person.roles;
  const unitRoles = heldOverUnits(person);
  return {
    ...rest,
    roles,
    permissions: permissionsOf(roles),
    ...(unitRoles.length > 0 ? { unitRoles } : {}),
    ...(roles.length < person.roles.length
      ? { adminNeedsCode: claims.throughSchool ? 'school' : 'local' }
      : {}),
  };
}

/** Never in the future: the sign-in server's clock may be ahead of ours. */
const signInTime = (authTime: number | undefined): Date | undefined =>
  authTime === undefined ? undefined : new Date(Math.min(authTime * 1000, Date.now()));

/** Nobody is linked, invited or changed on the way: whoever is not in the company yet stays out. */
async function pausedPrincipal(
  db: Database,
  claims: TokenClaims,
  reach: Reach,
  asked: Asked,
): Promise<Principal> {
  const which = reach === 'every' ? { opened: asked.opened } : reach;
  const person = await findPersonOfPausedCompany(db, claims.subject, claims.groups, which);
  if (!person) {
    throw new ApiError('not_found', 'You have no LMS that is paused for a move');
  }
  const principal = keepSignIn(principalOf(person, claims), claims, reach === 'every');
  checkPage(principal, asked);
  return principal;
}

/**
 * For a web token: the person's mapped roles are brought in line with the token's groups. `asked`
 * says which of the account's LMSs was meant.
 */
export async function loadPrincipal(
  db: Database,
  claims: TokenClaims,
  log: Log = silentLog,
  asked: Asked = { writes: false },
  tiedTo: TiedTo = cannotTell,
): Promise<Principal> {
  const reach = await reachOf(db, claims, tiedTo);
  if (asked.paused) {
    return pausedPrincipal(db, claims, reach, asked);
  }
  const which = await whichOrganisation(db, claims, reach, { asked, log });
  const find: FindPerson = (store, { subject, groups, authTime }) =>
    findPersonForSignIn(store, subject, groups, which, signInTime(authTime));
  const principal = await principalFor(db, claims, { reach, find }, log);
  await checkInvite(db, principal, asked);
  checkPage(principal, asked);
  return principal;
}

/**
 * For an assistant token: the roles already stored, and never a sign-in group sync. A role from a
 * group counts for a day after the person last signed in to the LMS itself.
 */
export async function loadAssistantPrincipal(
  db: Database,
  claims: TokenClaims,
  tiedTo: TiedTo = cannotTell,
): Promise<Principal> {
  const client = claims.assistantClient;
  const denied = () => new ApiError('forbidden', 'This connection is not allowed');
  if (!client) {
    throw denied();
  }

  const allowed = async (store: Database, principal: Principal) => {
    const settings = await getMcpSettings(store, principal.organisationId);
    if (!settings.enabled || !settings[client]) {
      throw denied();
    }
    const mayWrite = settings.write && claims.assistantWrites === true;
    const assistant = { client, mayWrite };
    // Added to the same object, which is what the sign-in is remembered by.
    return Object.assign(principal, { toolsOff: settings.groupsOff, assistant });
  };
  // Read fresh settings even for an existing token. Active learners need no write transaction.
  const way = asStored(await reachOf(db, claims, tiedTo));
  const known = await way.find(db, claims);
  if (known?.status === 'active') {
    return allowed(db, principalOf(known, claims));
  }

  // Roll back any first-time account link or invitation activation if the policy refuses it.
  return db.transaction(async (tx) => allowed(tx, await principalFor(tx, claims, way)));
}
