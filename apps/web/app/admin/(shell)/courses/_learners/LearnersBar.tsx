'use client';

import { Button } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { FilterMenu } from '../../../_list/FilterMenu';
import { ActionLink } from '../../../_ui/parts';
import { gradebookPath } from '../_gradebook/address';
import { AmongFilter } from './AmongFilter';
import { ExportFields } from './ExportFields';
import { LEARNER_STATUSES } from './learner-filter';
import { EXPORT_COPY as C, LEARNERS_COPY, onlyText, STATUS_WORDS } from './learners-copy';
import type { Listed } from './load';
import * as S from './styles';
import type { useLearnerList } from './useLearnerList';

export interface LearnersBarProps {
  courseId: string;
  list: ReturnType<typeof useLearnerList>;
  view: Listed;
  /** False for a manager of some teams, who is given only their people. */
  everyone?: boolean;
  /** Whether the person looking may see groups. */
  groups: boolean;
  /** Stands after the rest. */
  children: ReactNode;
}

/** Whom the list has, or null where that is said below: nobody, or only some by their status. */
function leadOf({ status, among, rows }: Listed, everyone: boolean): string | null {
  if (among) {
    return among.gone ? null : onlyText(among);
  }
  if (status !== 'all' || rows.length === 0) {
    return null;
  }
  return everyone ? LEARNERS_COPY.everyone : LEARNERS_COPY.teams;
}

function ExportButton({ list, view }: Pick<LearnersBarProps, 'list' | 'view'>): JSX.Element {
  const { file } = list;
  return (
    <S.Export>
      <Button
        variant="secondary"
        onClick={file.run}
        loading={file.busy}
        busyLabel={C.busy}
        // The filters leave nobody, so there is nothing to save.
        disabled={view.rows.length === 0}
      >
        {C.label}
      </Button>
    </S.Export>
  );
}

/** Whom the list shows, and a file with all of them, not only those on this page. */
export function LearnersBar(props: LearnersBarProps): JSX.Element {
  const { courseId, list, view, everyone = true, groups, children } = props;
  const lead = leadOf(view, everyone);
  const items = LEARNER_STATUSES.map((one) => ({
    id: one,
    label: STATUS_WORDS[one],
    checked: one === view.status,
    onSelect: () => list.filter(one),
  }));
  return (
    <S.Bar>
      <S.Head>
        <AmongFilter chosen={view.among ?? null} groups={groups} onChoose={list.choose} />
        <S.Filter>
          <FilterMenu words={STATUS_WORDS[view.status]} items={items} />
        </S.Filter>
        {lead === null ? null : <S.Lead data-names={view.among ? '' : undefined}>{lead}</S.Lead>}
        <S.Ends>
          <ActionLink href={gradebookPath(courseId)}>{LEARNERS_COPY.gradebook}</ActionLink>
          <ExportButton list={list} view={view} />
          {children}
        </S.Ends>
        <ExportFields
          fields={list.fields}
          onApply={list.setFields}
          disabled={list.file.busy || view.rows.length === 0}
        />
      </S.Head>
    </S.Bar>
  );
}
