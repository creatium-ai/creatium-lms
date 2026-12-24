'use client';

import {
  NO_ROLE,
  PEOPLE_LIMITS,
  PEOPLE_ROLE_FILTERS,
  PERSON_STATUSES,
  type Role,
} from '@open-lms/contracts';
import { Select, ToggleGroup, type SelectOption, type ToggleGroupOption } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ListSearch } from '../../../_list/ListSearch';
import { STATUS_COPY } from '../_copy/people';
import { LEARNER_LABEL, roleGroupLabel, rolesShown } from '../_copy/roles';
import { withFilters, type Filters, type ListState } from './list-state';
import type { Navigate } from './navigation';
import * as S from './styles';

const ANY = 'any';

const STATUS_OPTIONS: readonly SelectOption[] = [
  { value: ANY, label: 'Any status' },
  ...PERSON_STATUSES.map((status) => ({ value: status, label: STATUS_COPY[status].label })),
];
const roleChoices = (roles: readonly Role[]): ToggleGroupOption[] => [
  { value: ANY, label: 'All' },
  ...roles.map((role) => ({ value: role, label: roleGroupLabel(role) })),
  { value: NO_ROLE, label: `${LEARNER_LABEL}s` },
];

const oneOf = <T extends string>(all: readonly T[], value: string): T | null =>
  all.find((known) => known === value) ?? null;

export interface ListToolbarProps {
  state: ListState;
  go: Navigate;
}

interface RoleFilterProps {
  role: Filters['role'];
  onRole: (role: Filters['role']) => void;
}

function RoleFilter({ role, onRole }: RoleFilterProps): JSX.Element {
  // An address can still ask for a role that is no longer given.
  const roles = rolesShown((shown) => shown === role);
  return (
    <S.RoleChoices>
      <ToggleGroup
        aria-label="Role"
        value={role ?? ANY}
        onChange={(value) => onRole(oneOf(PEOPLE_ROLE_FILTERS, value))}
        options={roleChoices(roles)}
      />
    </S.RoleChoices>
  );
}

/** Search and filters. Each change is a new address, starting again at the first page. */
export function ListToolbar({ state, go }: ListToolbarProps): JSX.Element {
  const filter = (change: Partial<Filters>): void =>
    go((asked) => withFilters(asked, change), 'push');
  return (
    <S.Toolbar role="search" aria-label="People">
      <RoleFilter role={state.role} onRole={(role) => filter({ role })} />
      <Select
        size="lg"
        aria-label="Status"
        options={STATUS_OPTIONS}
        value={state.status ?? ANY}
        active={state.status !== null}
        onChange={(value) => filter({ status: oneOf(PERSON_STATUSES, value) })}
      />
      <ListSearch
        query={state.q}
        onQuery={(q) => go((asked) => withFilters(asked, { q }), 'replace')}
        label="Search people by name or email"
        placeholder="Search people"
        maxLength={PEOPLE_LIMITS.search}
        spokenHint
      />
    </S.Toolbar>
  );
}
