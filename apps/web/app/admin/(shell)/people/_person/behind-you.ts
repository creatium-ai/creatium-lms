import type { OwnValue, Person, Role } from '@open-lms/contracts';
import { BY_HAND } from '../_copy/roles';
import type { GivenValue, PersonAction } from './rules';

interface Visible {
  displayName: string | null;
  email: string;
  status: Person['status'];
  hasSignedIn: boolean;
  roles: Record<string, string[]>;
  /** By the id of the field. */
  own: Record<string, OwnValue['value'] | null>;
}

const visible = (person: Person): Visible => ({
  displayName: person.displayName,
  email: person.email,
  status: person.status,
  hasSignedIn: person.hasSignedIn,
  roles: Object.fromEntries(person.roles.map(({ role, sources }) => [role, [...sources].sort()])),
  own: Object.fromEntries((person.ownFields ?? []).map(({ id, value }) => [id, value])),
});

function withRole(
  roles: Record<string, string[]>,
  role: Role,
  held: boolean,
): Record<string, string[]> {
  const others = (roles[role] ?? []).filter((source) => source !== BY_HAND);
  const sources = held ? [...others, BY_HAND].sort() : others;
  const rest = Object.entries(roles).filter(([name]) => name !== role);
  return Object.fromEntries(sources.length > 0 ? [...rest, [role, sources]] : rest);
}

const withValues = (own: Visible['own'], given: readonly GivenValue[] = []): Visible['own'] => ({
  ...own,
  ...Object.fromEntries(given.map(({ id, value }) => [id, value])),
});

function expected(shown: Visible, action: PersonAction): Visible {
  switch (action.kind) {
    case 'edit':
      return {
        ...shown,
        displayName: action.changes.displayName?.trim() ?? shown.displayName,
        email: action.changes.email?.trim().toLowerCase() ?? shown.email,
        own: withValues(shown.own, action.changes.ownFields),
      };
    case 'deactivate':
      return { ...shown, status: 'deactivated' };
    case 'reactivate':
      return { ...shown, status: shown.hasSignedIn ? 'active' : 'invited' };
    default:
      return { ...shown, roles: withRole(shown.roles, action.role, action.kind === 'give_role') };
  }
}

const sorted = (state: Visible): string =>
  JSON.stringify({
    ...state,
    roles: Object.entries(state.roles).sort(),
    own: Object.entries(state.own)
      .filter(([, value]) => value !== null)
      .sort(([one], [other]) => one.localeCompare(other)),
  });

/**
 * True when the fresh person is not what the page showed plus the viewer's own change (pass null
 * for a change that was refused): someone else changed them meanwhile.
 */
export function changedBehindYou(
  shown: Person,
  action: PersonAction | null,
  fresh: Person,
): boolean {
  const before = visible(shown);
  const after = visible(fresh);
  // Only some answers tell of the company's own fields.
  const own = fresh.ownFields === undefined ? {} : null;
  const wanted = action ? expected(before, action) : before;
  return sorted(own ? { ...wanted, own } : wanted) !== sorted(after);
}
