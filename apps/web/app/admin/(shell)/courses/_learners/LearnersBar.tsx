'use client';

import type { LearnerStatus } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { FilterMenu } from '../../../_list/FilterMenu';
import type { FileExport } from '../../../_ui/useFileExport';
import { LEARNER_STATUSES } from './learner-filter';
import { EXPORT_COPY as C, LEARNERS_COPY, STATUS_WORDS } from './learners-copy';
import * as S from './styles';

export interface LearnersBarProps {
  file: FileExport;
  status: LearnerStatus;
  /** The filter leaves nobody, so there is nothing to save. */
  nobody: boolean;
  /** False for a manager of some teams, who is given only their people. */
  everyone?: boolean;
  onFilter: (status: LearnerStatus) => void;
  /** Stands after the rest. */
  children: ReactNode;
}

/** Whom the list shows, and a file with all of them, not only those on this page. */
export function LearnersBar(props: LearnersBarProps): JSX.Element {
  const { file, status, nobody, everyone = true, onFilter, children } = props;
  const items = LEARNER_STATUSES.map((one) => ({
    id: one,
    label: STATUS_WORDS[one],
    checked: one === status,
    onSelect: () => onFilter(one),
  }));
  return (
    <S.Bar>
      <S.Head>
        <S.Filter>
          <FilterMenu words={STATUS_WORDS[status]} items={items} />
        </S.Filter>
        {status === 'all' && !nobody ? (
          <S.Lead>{everyone ? LEARNERS_COPY.everyone : LEARNERS_COPY.teams}</S.Lead>
        ) : null}
        <S.Export>
          <Button
            variant="secondary"
            onClick={file.run}
            loading={file.busy}
            busyLabel={C.busy}
            disabled={nobody}
          >
            {C.label}
          </Button>
        </S.Export>
        {children}
      </S.Head>
    </S.Bar>
  );
}
