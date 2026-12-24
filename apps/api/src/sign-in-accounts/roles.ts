import { type AdminCall } from './admin-api.js';
import { AccountsFault, type Step } from './fault.js';
import { isObject, listFrom, userPath } from './users.js';

type Named = Record<string, unknown>;

/** Roles as the server lists them, or a fault when an entry is not one. */
async function rolesFrom(call: AdminCall, path: string, step: Step): Promise<Named[]> {
  const listed = await listFrom(call, path, step);
  if (!listed.every(isObject)) {
    throw new AccountsFault('unreadable', { step });
  }
  return listed;
}

const mappings = (id: string): string => `${userPath(id)}/role-mappings/realm`;

export async function holdsRole(call: AdminCall, id: string, name: string): Promise<boolean> {
  return (await rolesFrom(call, mappings(id), 'roles')).some((role) => role.name === name);
}

/** Also through a group or another role, which is how the sign-in server itself looks. */
export async function holdsRoleAnyWay(call: AdminCall, id: string, name: string): Promise<boolean> {
  const held = await rolesFrom(call, `${mappings(id)}/composite`, 'roles');
  return held.some((role) => role.name === name);
}

/**
 * Makes sure the account holds a realm role, by exactly that name. The role is taken from the
 * ones the server offers for this account, which is all a client that manages users may read.
 * Asking again for a role that is held changes nothing.
 */
export async function ensureRole(
  call: AdminCall,
  id: string,
  name: string,
): Promise<'held' | 'given'> {
  if (await holdsRole(call, id, name)) {
    return 'held';
  }
  const path = mappings(id);
  const offered = await rolesFrom(call, `${path}/available`, 'role_offer');
  const role = offered.find((one) => one.name === name && typeof one.id === 'string');
  if (!role) {
    throw new AccountsFault('no_role', { step: 'role_offer' });
  }
  const { status } = await call({ method: 'POST', path, body: [{ id: role.id, name }] });
  if (status !== 204 && status !== 200) {
    throw new AccountsFault('status', { step: 'role', status });
  }
  return 'given';
}

/** Takes a realm role back from the account itself. One that is not held is no fault. */
export async function removeRole(call: AdminCall, id: string, name: string): Promise<void> {
  const path = mappings(id);
  const role = (await rolesFrom(call, path, 'roles')).find((one) => one.name === name);
  if (!role) {
    return;
  }
  const { status } = await call({ method: 'DELETE', path, body: [{ id: role.id, name }] });
  if (status !== 204 && status !== 200) {
    throw new AccountsFault('status', { step: 'role', status });
  }
}
