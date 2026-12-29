import type { OrgUnit, OrgUnitMember, UnitRoleHolder } from '@open-lms/contracts';
import { ROLE_LABELS } from '../../../_menu/access';
import { BY_HAND } from '../_actions/rules';
import { sourceName } from './org-tree';

export const PEOPLE_COPY = {
  title: 'People',
  search: 'Search people in this team',
  searchHint: 'Search people',
  below: 'Include teams inside',
  empty: 'No one is in this team yet.',
  emptyBelow: 'No one is in this team or the teams inside.',
  notFound: 'No one here matches this search.',
  more: 'Show more people',
  list: 'People in this team',
  loading: 'Loading people',
};

/** What joins a member's count of courses and the day they last learned into one line. */
export const LEARNING_COPY = {
  done: ' done',
  lastLearned: '· last learned ',
  notStarted: 'not started',
};

export const MANAGERS_COPY = {
  title: 'Managers',
  none: 'No one yet',
  empty: 'A manager sees the people and progress here and in the teams inside.',
  more: 'Show more managers',
  list: 'Managers of this team',
  change: 'Change',
  changeWhat: ' managers on the Roles page',
};

/** Who manages the team, short enough for one line. */
export function managersLine(names: readonly string[], more: boolean): string {
  const [first, ...rest] = names;
  if (first === undefined) {
    return MANAGERS_COPY.none;
  }
  if (rest.length === 0 && !more) {
    return first;
  }
  return more ? `${first} and others` : `${first} and ${rest.length} more`;
}

export const personName = (person: { displayName: string | null; email: string }): string =>
  person.displayName ?? person.email;

/** The units a person is in, for a list that also covers the units below. */
export function memberPlaces(
  member: OrgUnitMember,
  unit: OrgUnit,
  known: Readonly<Record<string, OrgUnit>>,
): string {
  const ids = [...new Set(member.memberships.map((held) => held.orgUnitId))];
  const names = ids.map((id) => (id === unit.id ? unit.name : known[id]?.name));
  const named = names.filter((name) => name !== undefined);
  return named.length === names.length ? `In ${named.join(', ')}` : 'In a team inside';
}

/** Where a place or a role came from, when no one gave it by hand and the page has not said so. */
export function givenBy(sources: readonly string[], said: string = BY_HAND): string | null {
  const others = [...new Set(sources)].filter((source) => source !== BY_HAND && source !== said);
  return others.length === 0 ? null : `Kept by ${others.map(sourceName).join(' and ')}`;
}

const isRole = (role: string): role is keyof typeof ROLE_LABELS => Object.hasOwn(ROLE_LABELS, role);

export const holderRoles = (holder: UnitRoleHolder): string =>
  [...new Set(holder.roles.map(({ role }) => (isRole(role) ? ROLE_LABELS[role] : role)))].join(
    ', ',
  );
