import type { JWTPayload } from 'jose';
import { GroupPath, SamlGroupKey } from '@open-lms/contracts';

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function schoolAlias(alias: unknown): alias is string {
  return (
    typeof alias === 'string' &&
    /^[\w-]+$/.test(alias) &&
    alias !== '__proto__' &&
    alias !== 'prototype' &&
    !Object.hasOwn(Object.prototype, alias)
  );
}

function schoolGroups({ saml_idp: alias, saml_groups }: JWTPayload): string[] {
  // Linked accounts can carry several schools' groups. Only the session's school applies.
  if (
    !schoolAlias(alias) ||
    typeof saml_groups !== 'object' ||
    saml_groups === null ||
    Array.isArray(saml_groups) ||
    !Object.hasOwn(saml_groups, alias)
  ) {
    return [];
  }
  const names = (saml_groups as Record<string, unknown>)[alias];
  if (!strings(names)) {
    return [];
  }
  const keys = names.map((name) => `saml:${alias}:${name}`);
  return keys.every((key) => SamlGroupKey.safeParse(key).success) ? keys : [];
}

const MAX_DIRECTORY_GROUPS = 500;

export interface GroupClaims {
  /** For roles, including school keys. A missing claim withdraws previous grants. */
  groups?: string[];
  /** Only a complete list from Keycloak can replace directory memberships. */
  directoryGroups?: string[];
}

export function groupClaims(payload: JWTPayload): GroupClaims {
  const raw = strings(payload.groups) ? payload.groups : undefined;
  const paths = raw?.filter((path) => GroupPath.safeParse(path).success);
  const school = schoolGroups(payload);
  if (!paths && !school.length) {
    return {};
  }
  // An empty list says that the person left every group. A partial one must never say it.
  const complete = raw && paths?.length === raw.length && raw.length <= MAX_DIRECTORY_GROUPS;
  return {
    groups: [...new Set([...(paths ?? []), ...school])],
    ...(complete && { directoryGroups: [...new Set(paths)] }),
  };
}
