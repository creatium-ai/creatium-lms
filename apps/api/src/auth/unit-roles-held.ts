import { unitPermissionsOf, type UnitRoleHeld } from '@open-lms/contracts';
import { type SignedInPerson } from '@open-lms/db';

// A stored role that cannot be held over a unit gives nothing there, so it is not carried.
export function heldOverUnits(person: SignedInPerson): UnitRoleHeld[] {
  return (person.unitRoles ?? []).flatMap(({ role, orgUnitId }) => {
    const permissions = unitPermissionsOf(role);
    return permissions.length > 0 ? [{ orgUnitId, role, permissions }] : [];
  });
}
