import { asShown } from '../../../../../_api/one-admin';
import { ROLE_PERMISSIONS, ROLES, type Permission, type Role } from '@open-lms/contracts';

/**
 * The roles this person may tie to a group. The API's rule: a role that allows more than the
 * person may do themselves is not theirs to give. Of the two admin roles only the shown one is.
 */
export const rolesToGive = (held: readonly Permission[]): Role[] =>
  ROLES.filter(
    (role) =>
      role === asShown(role) &&
      ROLE_PERMISSIONS[role].every((permission) => held.includes(permission)),
  );
