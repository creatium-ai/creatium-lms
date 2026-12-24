'use client';

import { useId, type JSX } from 'react';
import { GROUPS_PATH } from '../groups/_list/list-state';
import * as L from './layout';
import type { PersonGroupRow, PersonGroupsView } from './person-groups';
import * as S from './styles';

const TITLE = 'Groups';
const NONE = 'Not in any group.';
const MORE = 'There are more. Open Groups to find them.';
const PROBLEM = 'The groups could not be loaded. Reload to try again.';

function InGroups({ groups, more }: { groups: PersonGroupRow[]; more: boolean }): JSX.Element {
  if (groups.length === 0) {
    return <S.Small>{NONE}</S.Small>;
  }
  return (
    <S.Stack>
      <S.PlainList aria-label={TITLE}>
        {groups.map(({ id, name, how }) => (
          <S.GroupItem key={id}>
            <S.GroupLink href={`${GROUPS_PATH}/${id}`}>{name}</S.GroupLink>
            <S.Small>{how}</S.Small>
          </S.GroupItem>
        ))}
      </S.PlainList>
      {more ? <S.Small>{MORE}</S.Small> : null}
    </S.Stack>
  );
}

/** The groups a person is in, each a link to it. People are added and removed on the group. */
export function GroupsSection({ view }: { view: PersonGroupsView }): JSX.Element {
  const title = useId();
  return (
    <L.SideBlock aria-labelledby={title}>
      <L.SideTitle id={title}>{TITLE}</L.SideTitle>
      {view.kind === 'in' ? (
        <InGroups groups={view.groups} more={view.more} />
      ) : (
        <S.Small role="status">{PROBLEM}</S.Small>
      )}
    </L.SideBlock>
  );
}
