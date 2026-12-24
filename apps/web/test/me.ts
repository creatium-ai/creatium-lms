import { PERMISSIONS, ROLE_PERMISSIONS, ROLES, type Role } from '@open-lms/contracts';
import type { Me, MeResult } from '../app/_api/me';

/** A person holding exactly the given roles and the permissions those roles carry. */
export function personWith(...roles: Role[]): Me {
  return {
    id: '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11',
    organisationId: '9b2f6c1e-1d7a-4a39-8a44-6f6f3a2b7c22',
    email: 'someone@example.org',
    displayName: 'Someone Example',
    roles: ROLES.filter((role) => roles.includes(role)),
    permissions: PERMISSIONS.filter((permission) =>
      roles.some((role) => ROLE_PERMISSIONS[role].includes(permission)),
    ),
  };
}

/** Someone who manages people and roles but not the platform: each admin role allows more. */
export const lesserAdmin = (): Me => {
  const admin = personWith('admin');
  return {
    ...admin,
    roles: [],
    permissions: admin.permissions.filter((permission) => permission !== 'platform.manage'),
  };
};

/** Someone with no role across the organization who manages one team. */
export const managerOfATeam = (): Me => ({
  ...personWith(),
  unitRoles: [
    {
      orgUnitId: 'aaaaaaaa-0000-4000-8000-000000000005',
      role: 'manager',
      permissions: ['people.read', 'progress.read'],
    },
  ],
});

export const signedInAs = (...roles: Role[]): MeResult => ({
  kind: 'ok',
  me: personWith(...roles),
});
