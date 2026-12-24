'use client';

import { Avatar, ChevronRightIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as S from '../../_list/styles';
import { KEEPER_COPY, memberCount } from '../_copy/groups';
import { keptBy } from '../_group/rules';
import { groupHref } from './list-state';
import type { GroupRow } from './load';
import { GroupLine } from './styles';

const CAPTION = 'Groups';

export interface GroupResultsProps {
  groups: readonly GroupRow[];
  /** The next groups are on their way; these stay, dimmed. */
  busy: boolean;
}

/** One page of groups: a row each, on one card where there is room for one. */
export function GroupResults({ groups, busy }: GroupResultsProps): JSX.Element {
  return (
    <S.ListCard aria-busy={busy || undefined}>
      <S.Rows aria-label={CAPTION}>
        {groups.map((group) => (
          <GroupLine key={group.id}>
            <Avatar name={group.name} />
            <S.RowWho>
              <S.NameLink href={groupHref(group.id)}>{group.name}</S.NameLink>
              <S.SecondLine>
                {memberCount(group.memberCount)} · {KEEPER_COPY[keptBy(group.source)].label}
              </S.SecondLine>
            </S.RowWho>
            <ChevronRightIcon size={16} />
          </GroupLine>
        ))}
      </S.Rows>
    </S.ListCard>
  );
}
