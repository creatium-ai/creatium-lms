import { ADMIN_ROLES, type PersonRole, type Role } from '@open-lms/contracts';

/** The one of the two admin roles that pages show and give. */
export const SHOWN_ADMIN = 'admin' satisfies Role;

const isAdminRole = (role: string): boolean => (ADMIN_ROLES as readonly string[]).includes(role);

/** The role as people see it: both admin roles may do the same, so both are Admin. */
export const asShown = <T extends string>(role: T): T | typeof SHOWN_ADMIN =>
  isAdminRole(role) ? SHOWN_ADMIN : role;

/** The person with one admin role in place of two, given by every source of either. */
export function withOneAdmin<T extends { roles: PersonRole[] }>(person: T): T {
  const merged = new Map<string, PersonRole>();
  for (const held of person.roles) {
    const role = asShown(held.role);
    const sources = [...new Set([...(merged.get(role)?.sources ?? []), ...held.sources])].sort();
    merged.set(role, role === SHOWN_ADMIN ? { role, sources } : { ...held, sources });
  }
  return { ...person, roles: [...merged.values()] };
}
