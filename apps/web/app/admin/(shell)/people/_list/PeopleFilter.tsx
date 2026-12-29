'use client';

import { NO_ROLE, type PersonStatus } from '@open-lms/contracts';
import type { MenuEntry } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { FilterMenu } from '../../../_list/FilterMenu';
import { EVERYONE, ROLE, STATUS, STATUS_CHOICES } from '../_copy/people';
import { rolesShown } from '../_copy/roles';
import { chosenWords, roleWords, type ShownRole } from './filter-words';
import type { Filters } from './list-state';

const STATUSES: readonly PersonStatus[] = ['active', 'invited', 'deactivated'];

type Chosen = Pick<Filters, 'role' | 'status'>;

export interface PeopleFilterProps extends Chosen {
  onFilter: (change: Partial<Chosen>) => void;
}

/**
 * Everyone, then the roles, then the statuses. One of each can hold at the same time,
 * and choosing it again lets it go.
 */
function choicesFor({ role, status, onFilter }: PeopleFilterProps): MenuEntry[] {
  // An address can still ask for a role that is no longer given.
  const roles: ShownRole[] = [...rolesShown((shown) => shown === role), NO_ROLE];
  return [
    {
      id: 'everyone',
      label: EVERYONE,
      checked: role === null && status === null,
      onSelect: () => onFilter({ role: null, status: null }),
    },
    { kind: 'heading', id: 'roles', label: ROLE },
    ...roles.map((one) => ({
      id: one,
      label: roleWords(one),
      checked: one === role,
      onSelect: () => onFilter({ role: one === role ? null : one }),
    })),
    { kind: 'heading', id: 'statuses', label: STATUS },
    ...STATUSES.map((one) => ({
      id: one,
      label: STATUS_CHOICES[one],
      checked: one === status,
      onSelect: () => onFilter({ status: one === status ? null : one }),
    })),
  ];
}

/** Whom the list shows, in one menu. Its button says what was chosen. */
export const PeopleFilter = (props: PeopleFilterProps): JSX.Element => (
  <FilterMenu words={chosenWords(props)} items={choicesFor(props)} />
);
