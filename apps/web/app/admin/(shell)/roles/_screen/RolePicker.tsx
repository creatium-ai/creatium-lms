import { NO_ROLE } from '@open-lms/contracts';
import type { JSX } from 'react';
import * as C from '../_copy/screen';
import { roleChoices } from '../_rules/shown';
import { rolesHref, type RoleChoice, type RolesState } from '../_state/address';
import type { RoleCount, RolesView } from '../_state/load';
import * as S from './RolePicker.styles';

export interface RolePickerProps {
  state: RolesState;
  counts: readonly RoleCount[];
  learners: RolesView['learners'];
}

/** The one place to pick a role: a card each, with how many hold it. The address keeps the pick. */
export function RolePicker({ state, counts, learners }: RolePickerProps): JSX.Element {
  const whoHas = (role: RoleChoice): string =>
    C.countText(role === NO_ROLE ? learners : counts.find((entry) => entry.role === role));
  return (
    <nav aria-label={C.PICK_ROLE}>
      <S.Cards>
        {roleChoices(counts, state.role).map((role) => (
          <S.RoleCard key={role} component="li">
            <S.Pick
              href={rolesHref({ ...state, role, after: null })}
              scroll={false}
              aria-current={role === state.role ? 'true' : undefined}
            >
              <S.Name>{C.nameOfRole(role)}</S.Name>
              <S.Count>{whoHas(role)}</S.Count>
            </S.Pick>
          </S.RoleCard>
        ))}
      </S.Cards>
    </nav>
  );
}
