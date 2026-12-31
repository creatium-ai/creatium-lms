import { type OwnAccount, type OwnAccounts } from '../invites/accounts.js';
import { type AdminCall } from './admin-api.js';
import { signsInByCode } from './by-code-role.js';
import { AccountsFault, type Step } from './fault.js';
import { ruleToShow } from './password-words.js';
import { ensureRole, removeRole } from './roles.js';
import { isLinked, isObject, linksOf, listFrom, setPassword, userPath } from './users.js';

const NOT_FOUND = 404;

/** By the id the sign-in carries. Undefined when it is no account of this server. */
async function read(call: AdminCall, id: string) {
  const { status, body } = await call({ method: 'GET', path: userPath(id) });
  if (status === NOT_FOUND) {
    return undefined;
  }
  if (status !== 200) {
    throw new AccountsFault('status', { step: 'lookup', status });
  }
  if (!isObject(body) || body.id !== id) {
    throw new AccountsFault('unreadable', { step: 'lookup' });
  }
  const { federationLink, attributes, enabled } = body;
  if (typeof federationLink === 'string' && federationLink) {
    return { id, directory: federationLink, enabled };
  }
  // Once from a directory that is not connected any more.
  const left = isObject(attributes) && attributes.LDAP_ID !== undefined;
  return { id, directory: left ? 'unknown' : undefined, enabled };
}

async function tiedTo(call: AdminCall, id: string): Promise<string[] | undefined> {
  const account = await read(call, id);
  if (!account) {
    return undefined;
  }
  const services = (await linksOf(call, id)).map((link) => {
    if (!isObject(link) || typeof link.identityProvider !== 'string') {
      throw new AccountsFault('unreadable', { step: 'links' });
    }
    return link.identityProvider;
  });
  return account.directory ? [...services, `directory:${account.directory}`] : services;
}

async function credentialsOf(call: AdminCall, id: string) {
  const listed = await listFrom(call, `${userPath(id)}/credentials`, 'credentials');
  if (!listed.every(isObject)) {
    throw new AccountsFault('unreadable', { step: 'credentials' });
  }
  return listed;
}

type Credential = Awaited<ReturnType<typeof credentialsOf>>[number];
const isAuthenticator = ({ type }: Credential): boolean => type === 'otp';

/** When the newest of these was set up. 0 when the server does not say. */
const since = (found: Credential[]): number =>
  Math.max(...found.map(({ createdDate }) => (typeof createdDate === 'number' ? createdDate : 0)));

async function look(call: AdminCall, id: string): Promise<OwnAccount | undefined> {
  const account = await read(call, id);
  if (!account) {
    return undefined;
  }
  const credentials = await credentialsOf(call, id);
  const passwords = credentials.filter(({ type }) => type === 'password');
  const password = passwords.length > 0;
  const passwordSince = password ? since(passwords) : 0;
  const authenticators = credentials.filter(isAuthenticator);
  return {
    password,
    ...(passwordSince ? { passwordSince } : {}),
    // Someone else, such as a school or a directory, may decide how the person signs in.
    managedHere:
      account.enabled !== false &&
      account.directory === undefined &&
      !(await isLinked(call, account)) &&
      (password || (await signsInByCode(call, id))),
    ...(authenticators.length > 0 ? { twoStepSince: since(authenticators) } : {}),
  };
}

async function remove(call: AdminCall, path: string, step: Step): Promise<boolean> {
  const { status } = await call({ method: 'DELETE', path });
  if (status !== 204 && status !== 200 && status !== NOT_FOUND) {
    throw new AccountsFault('status', { step, status });
  }
  return status !== NOT_FOUND;
}

/**
 * The role that asks for a code goes first. If the server stops there, the authenticator is
 * still set up and still asked for. The other way round, the next sign-in would demand a new one.
 */
async function turnOffTwoStep(call: AdminCall, id: string, adminRole: string): Promise<boolean> {
  let removed = false;
  await removeRole(call, id, adminRole);
  for (const { id: credential } of (await credentialsOf(call, id)).filter(isAuthenticator)) {
    if (typeof credential !== 'string') {
      throw new AccountsFault('unreadable', { step: 'credentials' });
    }
    const path = `${userPath(id)}/credentials/${encodeURIComponent(credential)}`;
    if (await remove(call, path, 'credentials')) {
      removed = true;
    }
  }
  return removed;
}

/** What people may change about their own account. The caller checks who and when. */
export function ownAccounts(call: AdminCall, adminRole: string): OwnAccounts {
  return {
    look: (id) => look(call, id),
    tiedTo: (id) => tiedTo(call, id),
    setPassword: async (id, password) => {
      const set = await setPassword(call, id, password);
      return set.ok ? set : { ok: false, rule: ruleToShow(set.rule, password) };
    },
    turnOffTwoStep: (id) => turnOffTwoStep(call, id, adminRole),
    askForCode: async (id) => {
      await ensureRole(call, id, adminRole);
    },
  };
}
