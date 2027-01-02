'use client';

import { EmptyState } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { ListProblem } from '../../../../_list/problem';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { AdminIcon } from '../../../../_ui/AdminIcon';
import { ActionLink } from '../../../../_ui/parts';
import { SettingsStack } from '../../../../_ui/settings';
import * as C from '../_copy';
import { BadgeTop } from './BadgeTop';
import * as S from './styles';

export function BadgeGone(): JSX.Element {
  return (
    <SettingsStack>
      <BadgeTop title={C.GONE.title} />
      <S.ListCard>
        <EmptyState
          icon={<AdminIcon name="award" />}
          title={C.GONE.title}
          body={C.GONE.body}
          action={<ActionLink href={C.BADGES_PATH}>{C.GONE.back}</ActionLink>}
        />
      </S.ListCard>
    </SettingsStack>
  );
}

export function BadgeProblem({ problem }: { problem: ListProblem }): JSX.Element {
  return (
    <SettingsStack>
      <BadgeTop title={C.BADGES} />
      <ProblemCard rows={C.ROWS} clearHref={C.BADGES_PATH} problem={problem} />
    </SettingsStack>
  );
}
