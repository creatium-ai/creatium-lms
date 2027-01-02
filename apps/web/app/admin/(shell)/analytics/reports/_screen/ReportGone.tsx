'use client';

import { EmptyState, FileIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { ListProblem } from '../../../../_list/problem';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { ActionLink, PageStack } from '../../../../_ui/parts';
import * as C from '../_copy';
import { ReportTop } from './ReportTop';
import * as S from './styles';

/** In place of a report that is not there, or not this person's to change. */
export function ReportGone({
  words = C.GONE,
}: {
  words?: { title: string; body: string };
}): JSX.Element {
  return (
    <PageStack>
      <ReportTop title={words.title} />
      <S.ListCard>
        <EmptyState
          icon={<FileIcon />}
          {...words}
          action={<ActionLink href={C.REPORTS_PATH}>{C.GONE.back}</ActionLink>}
        />
      </S.ListCard>
    </PageStack>
  );
}

export function ReportProblem({ problem }: { problem: ListProblem }): JSX.Element {
  return (
    <PageStack>
      <ReportTop title={C.REPORTS} />
      <ProblemCard rows={C.ROWS} clearHref={C.REPORTS_PATH} problem={problem} />
    </PageStack>
  );
}
