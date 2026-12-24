import { type OwnAccount, type OwnAccounts } from '../invites/accounts.js';
import { type AdminCall } from './admin-api.js';
import { signsInByCode } from './by-code-role.js';
import { AccountsFault, type Step } from './fault.js';
import { ruleToShow } from './password-words.js';
import { ensureRole, removeRole } from './roles.js';
import { isLinked, isObject, listFrom, setPassword, userPath } from './users.js';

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
  const { federationLink, attributes } = body;
  const directory = isObject(attributes) && attributes.LDAP_ID !== undefined;
  return { id, directory: directory || (typeof federationLink === 'string' && !!federationLink) };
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

/** When the newest authenticator was set up. 0 when the server does not say. */
const since = (found: Credential[]): number =>
  Math.max(...found.map(({ createdDate }) => (typeof createdDate === 'number' ? createdDate : 0)));

async function look(call: AdminCall, id: string): Promise<OwnAccount | undefined> {
  const account = await read(call, id);
  if (!account) {
    return undefined;
  }
  const credentials = await credentialsOf(call, id);
  const password = credentials.some(({ type }) => type === 'password');
  const authenticators = credentials.filter(isAuthenticator);
  return {
    password,
    // Someone else, such as a school or a directory, may decide how the person signs in.
    managedHere:
      !account.directory &&
      !(await isLinked(call, account)) &&
      (password || (await signsInByCode(call, id))),
    ...(authenticators.length > 0 ? { twoStepSince: since(authenticators) } : {}),
  };
}

async function remove(call: AdminCall, path: string, step: Step): Promise<void> {
  const { status } = await call({ method: 'DELETE', path });
  if (status !== 204 && status !== 200 && status !== NOT_FOUND) {
    throw new AccountsFault('status', { step, status });
  }
}

/**
 * The role that asks for a code goes first. If the server stops there, the authenticator is
 * still set up and still asked for. The other way round, the next sign-in would demand a new one.
 */
async function turnOffTwoStep(call: AdminCall, id: string, adminRole: string): Promise<void> {
  await removeRole(call, id, adminRole);
  for (const { id: credential } of (await credentialsOf(call, id)).filter(isAuthenticator)) {
    if (typeof credential !== 'string') {
      throw new AccountsFault('unreadable', { step: 'credentials' });
    }
    const path = `${userPath(id)}/credentials/${encodeURIComponent(credential)}`;
    await remove(call, path, 'credentials');
  }
}

/** What people may change about their own account. The caller checks who and when. */
export function ownAccounts(call: AdminCall, adminRole: string): OwnAccounts {
  return {
    look: (id) => look(call, id),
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
