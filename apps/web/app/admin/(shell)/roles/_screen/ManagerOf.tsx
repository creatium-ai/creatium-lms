'use client';

import type { PersonTeams } from '@open-lms/contracts';
import { Fragment, type JSX } from 'react';
import * as C from '../_copy/screen';
import { unitManagersHref } from '../_state/address';
import { InlineLink } from './panel-styles';
import * as S from './styles';

export interface ManagerOfProps {
  /** The first few teams the person manages, and how many there are. */
  teams: PersonTeams;
  /** True when the person is a manager of everything as well. */
  also: boolean;
  /** The page of the list this is on. */
  after: string | null;
}

/** Which teams someone manages. Each name leads to where its managers are changed. */
export function ManagerOf({ teams, also, after }: ManagerOfProps): JSX.Element {
  const { items, total } = teams;
  return (
    <S.Small>
      {also ? C.ALSO_MANAGER_OF : C.MANAGER_OF}{' '}
      {items.map(({ id, name }, place) => (
        <Fragment key={id}>
          {place === 0 ? null : ', '}
          <InlineLink href={unitManagersHref(id, after)}>{name}</InlineLink>
        </Fragment>
      ))}
      {total > items.length ? C.andMore(total - items.length) : null}
    </S.Small>
  );
}
