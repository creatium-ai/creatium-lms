import { createHash } from 'node:crypto';
import { type InvitedPerson } from '../invites/accounts.js';
import { type AdminCall } from './admin-api.js';
import { AccountsFault, type Step } from './fault.js';
import { type AccountSettings } from './settings.js';

/** An account on the sign-in server, as far as this module needs to know it. */
export interface Account {
  id: string;
  email?: string;
  disabled?: boolean;
  /** Whoever holds this account has shown that the address is theirs. */
  confirmed?: boolean;
  /** Kept by a directory the server reads from: its password is not the server's to set. */
  directory: boolean;
}

/** `rule` is the server's own sentence about its password rules, when it gave one. */
export type PasswordSet = { ok: true } | { ok: false; rule: string | undefined };

type Json = Record<string, unknown>;

export const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null;
export const userPath = (id: string): string => `/users/${encodeURIComponent(id)}`;
const sameAddress = (a: unknown, b: string): boolean =>
  typeof a === 'string' && a.toLowerCase() === b.toLowerCase();

/** A list the server answered with 200, or a fault that names the call. */
export async function listFrom(call: AdminCall, path: string, step: Step): Promise<unknown[]> {
  const { status, body } = await call({ method: 'GET', path });
  if (status !== 200) {
    throw new AccountsFault('status', { step, status });
  }
  if (!Array.isArray(body)) {
    throw new AccountsFault('unreadable', { step });
  }
  return body;
}

function toAccount(found: Json): Account {
  const { id, email, federationLink } = found;
  if (typeof id !== 'string' || id === '') {
    throw new AccountsFault('unreadable', { step: 'lookup' });
  }
  return {
    id,
    ...(typeof email === 'string' ? { email } : {}),
    directory: typeof federationLink === 'string' && federationLink !== '',
    ...(found.emailVerified === true ? { confirmed: true } : {}),
    ...(found.enabled === false ? { disabled: true } : {}),
  };
}

/**
 * The one account with exactly this address. The server is asked for an exact match and the
 * address is compared again here, so a person is never handed an account whose address only
 * holds theirs. Two accounts with one address is a fault: neither is picked.
 */
export async function findAccount(call: AdminCall, email: string): Promise<Account | undefined> {
  const path = `/users?email=${encodeURIComponent(email)}&exact=true`;
  const listed = await listFrom(call, path, 'lookup');
  if (!listed.every(isObject)) {
    throw new AccountsFault('unreadable', { step: 'lookup' });
  }
  const exact = listed.filter((entry) => sameAddress(entry.email, email));
  if (exact.length > 1) {
    throw new AccountsFault('ambiguous', { step: 'lookup' });
  }
  return exact.length === 1 ? toAccount(exact[0]) : undefined;
}

/** The account with this id, if the server still has it. */
export async function accountIfThere(call: AdminCall, id: string): Promise<Account | undefined> {
  const { status, body } = await call({ method: 'GET', path: userPath(id) });
  if (status === 404) {
    return undefined;
  }
  if (status !== 200) {
    throw new AccountsFault('status', { step: 'lookup', status });
  }
  if (!isObject(body) || body.id !== id) {
    throw new AccountsFault('unreadable', { step: 'lookup' });
  }
  return toAccount(body);
}

/** The account a sign-in came from. One the server no longer has is a fault. */
export async function accountById(call: AdminCall, id: string): Promise<Account> {
  const account = await accountIfThere(call, id);
  if (!account) {
    throw new AccountsFault('status', { step: 'lookup', status: 404 });
  }
  return account;
}

/** Allowed in an email address, but refused by Keycloak in a username. */
const NOT_IN_USERNAME = /[!#$%&'*/=?^`{|}~]/g;

/**
 * The address is the username too, unless it holds such a character: `o'neil@` becomes `o_neil.` and
 * a short hash of the address, so that it cannot be the username of someone at `o_neil@`. Nobody
 * has to know it: people sign in with their address, and accounts are looked up by that.
 */
function usernameFor(email: string): string {
  const allowed = email.replace(NOT_IN_USERNAME, '_');
  if (allowed === email) {
    return email;
  }
  const hash = createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 12);
  const at = allowed.lastIndexOf('@');
  return `${allowed.slice(0, at)}.${hash}${allowed.slice(at)}`;
}

/**
 * A new account with no credential. A clash means someone made it a moment ago. Without a name
 * the person gives it at the first sign-in, or checks the one filled in. Asked for here, because the server's own check for a missing
 * name opens the same page with both fields already marked as wrong.
 */
export async function createAccount(
  call: AdminCall,
  email: string,
  { name, knownAs }: Pick<InvitedPerson, 'name' | 'knownAs'> = {},
): Promise<{ outcome: 'created' | 'exists'; location?: string }> {
  const profile = name ?? { ...knownAs, requiredActions: [NAME_ASKED] };
  const username = usernameFor(email);
  const body = { username, email, emailVerified: true, enabled: true, ...profile };
  const { status, location } = await call({ method: 'POST', path: '/users', body });
  if (status === 201) {
    return { outcome: 'created', location };
  }
  if (status === 409) {
    return { outcome: 'exists' };
  }
  throw new AccountsFault('status', { step: 'create', status });
}

const NAME_ASKED = 'UPDATE_PROFILE';

/**
 * Gives an account its name, so the first sign-in does not stop to ask for one. All of the
 * account is sent back as it was read: what is left out could be taken as emptied.
 */
export async function nameAccount(
  call: AdminCall,
  id: string,
  name: NonNullable<InvitedPerson['name']>,
): Promise<void> {
  const path = userPath(id);
  const read = await call({ method: 'GET', path });
  if (read.status !== 200) {
    throw new AccountsFault('status', { step: 'lookup', status: read.status });
  }
  if (!isObject(read.body) || read.body.id !== id) {
    throw new AccountsFault('unreadable', { step: 'lookup' });
  }
  const asked = Array.isArray(read.body.requiredActions) ? read.body.requiredActions : [];
  const requiredActions = asked.filter((action) => action !== NAME_ASKED);
  const body = { ...read.body, ...name, requiredActions };
  const { status } = await call({ method: 'PUT', path, body });
  if (status !== 204 && status !== 200) {
    throw new AccountsFault('status', { step: 'name', status });
  }
}

/** Only Keycloak's creation receipt can tie a later lookup to the account we just made. */
export function createdUserId(
  location: string | undefined,
  { baseUrl, realm }: AccountSettings,
): string | undefined {
  if (!location) {
    return undefined;
  }
  try {
    const path = new URL(location, baseUrl).pathname;
    const match = /\/admin\/realms\/([^/]+)\/users\/([^/]+)$/.exec(path);
    return match && decodeURIComponent(match[1]) === realm
      ? decodeURIComponent(match[2])
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether the account can already be signed in to: by a credential of any kind, through a
 * directory, or through another sign-in provider linked to it.
 */
export async function hasWayIn(call: AdminCall, account: Account): Promise<boolean> {
  if (account.directory) {
    return true;
  }
  const credentials = await listFrom(call, `${userPath(account.id)}/credentials`, 'credentials');
  if (credentials.length > 0) {
    return true;
  }
  return isLinked(call, account);
}

/** Whether someone else's sign-in, such as a school's, can sign this account in. */
export async function isLinked(call: AdminCall, { id }: Pick<Account, 'id'>): Promise<boolean> {
  return (await linksOf(call, id)).length > 0;
}

export const linksOf = (call: AdminCall, id: string): Promise<unknown[]> =>
  listFrom(call, `${userPath(id)}/federated-identity`, 'links');

function ruleIn(body: unknown): string | undefined {
  const { error_description: described, errorMessage } = isObject(body) ? body : {};
  const said = [described, errorMessage].find(
    (text): text is string => typeof text === 'string' && text.trim() !== '',
  );
  return said?.trim();
}

/** Sets a password the person keeps: they are not asked to change it at sign-in. */
export async function setPassword(
  call: AdminCall,
  id: string,
  password: string,
): Promise<PasswordSet> {
  const body = { type: 'password', value: password, temporary: false };
  const answer = await call({ method: 'PUT', path: `${userPath(id)}/reset-password`, body });
  if (answer.status === 204 || answer.status === 200) {
    return { ok: true };
  }
  if (answer.status === 400) {
    return { ok: false, rule: ruleIn(answer.body) };
  }
  throw new AccountsFault('status', { step: 'password', status: answer.status });
}
