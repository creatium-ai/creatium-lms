import type { Scope } from './org-tree-read.ts';
import { permissionsNow } from './people.ts';
import { PEOPLE, type MockPerson } from './personas.ts';

const NONCE = /~.*$/;
const NEEDED = 'progress.read';

/** The units a caller reads progress in, or null when there are none. */
export function progressReach(token: string): Scope | null {
  if (permissionsNow(token).includes(NEEDED)) {
    return 'all';
  }
  const people: Record<string, MockPerson | undefined> = PEOPLE;
  const units = (people[token.replace(NONCE, '')]?.unitRoles ?? [])
    .filter((held) => held.permissions.includes(NEEDED))
    .map((held) => held.orgUnitId);
  return units.length > 0 ? units : null;
}
