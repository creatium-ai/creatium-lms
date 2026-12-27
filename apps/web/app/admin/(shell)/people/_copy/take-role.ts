import { permissionsOf, type Person, type Role } from '@open-lms/contracts';
import { cannotBeGiven } from '../_person/rules';
import { nameOf } from './people';
import { isGiven, roleLabel, sourcesNote } from './roles';

/** What the dialog says before something is taken away. */
export interface TakeQuestion {
  title: string;
  message: string;
  confirm: string;
}

/** What someone can no longer do without the role. Only what is true of each on its own. */
const LOST: Readonly<Partial<Record<Role, string>>> = {
  admin: 'run the LMS',
  author: 'make or publish courses',
  // They may still manage a team, and see the people in it.
  manager: 'see how everyone is doing',
  auditor: 'read the audit log',
};

const sourcesOf = (person: Person, role: Role): readonly string[] =>
  person.roles.find((held) => held.role === role)?.sources ?? [];

function whatIsKept(person: Person, role: Role): string {
  const others = permissionsOf(
    person.roles.map((held) => held.role).filter((name) => name !== role),
  );
  const stillAllowed = permissionsOf([role]).every((permission) => others.includes(permission));
  const lost = LOST[role];
  return stillAllowed || lost === undefined
    ? 'They keep their account, their courses and their other roles.'
    : `They keep their account and courses, but can no longer ${lost}.`;
}

function wayBack(person: Person, role: Role): string {
  if (!isGiven(role)) {
    return 'This role is no longer given to anyone new, so you cannot give it back.';
  }
  return cannotBeGiven(person)
    ? 'You can give the role back once they are active again.'
    : 'You can give the role back.';
}

/** Who loses which role, what that means for them, and whether it can be undone. */
export function takeRoleQuestion(person: Person, role: Role): TakeQuestion {
  const name = nameOf({ name: person.displayName, email: person.email });
  // Null when an admin's own change is all that gives the role.
  const alsoFrom = sourcesNote(sourcesOf(person, role));
  return {
    title: `Take the ${roleLabel(role)} role from ${name}?`,
    message: alsoFrom ?? `${whatIsKept(person, role)} ${wayBack(person, role)}`,
    confirm: 'Remove role',
  };
}
