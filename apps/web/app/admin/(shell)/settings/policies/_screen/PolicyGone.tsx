'use client';

import { EmptyState, FileIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { ListProblem } from '../../../../_list/problem';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { ActionLink } from '../../../../_ui/parts';
import { SettingsStack } from '../../../../_ui/settings';
import * as C from '../_copy';
import { PolicyTop } from './PolicyTop';
import * as S from './styles';

export function PolicyGone(): JSX.Element {
  return (
    <SettingsStack>
      <PolicyTop title={C.GONE.title} />
      <S.ListCard>
        <EmptyState
          icon={<FileIcon />}
          title={C.GONE.title}
          body={C.GONE.body}
          action={<ActionLink href={C.POLICIES_PATH}>{C.GONE.back}</ActionLink>}
        />
      </S.ListCard>
    </SettingsStack>
  );
}

export function PolicyProblem({ problem }: { problem: ListProblem }): JSX.Element {
  return (
    <SettingsStack>
      <PolicyTop title={C.POLICIES} />
      <ProblemCard rows={C.ROWS} clearHref={C.POLICIES_PATH} problem={problem} />
    </SettingsStack>
  );
}
