'use client';

import type { PersonTeams } from '@open-lms/contracts';
import { useId, type JSX } from 'react';
import { unitHref } from '../../organisation/_actions/rules';
import { NO_TEAM } from '../_copy/people';
import * as L from './layout';
import * as S from './styles';

const TITLE = 'Teams';

/** The teams a person is in, each a link to it. The API gives only those the viewer may open. */
export function TeamsSection({ teams }: { teams: PersonTeams }): JSX.Element {
  const title = useId();
  const more = teams.total - teams.items.length;
  return (
    <L.SideBlock aria-labelledby={title}>
      <L.SideTitle id={title}>{TITLE}</L.SideTitle>
      {teams.items.length === 0 ? (
        <S.Small>{NO_TEAM}</S.Small>
      ) : (
        <S.PlainList aria-label={TITLE}>
          {teams.items.map(({ id, name }) => (
            <S.GroupItem key={id}>
              <S.GroupLink href={unitHref(id)}>{name}</S.GroupLink>
            </S.GroupItem>
          ))}
        </S.PlainList>
      )}
      {more > 0 ? <S.Small>{`and ${more} more`}</S.Small> : null}
    </L.SideBlock>
  );
}
