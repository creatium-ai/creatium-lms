'use client';

import { Button, Lozenge, Menu, RowList, Table, type TableColumn } from '@open-lms/maker-ui';
import { Fragment, type JSX } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { actionsFor } from '../_assigned/assign-copy';
import { DUE_COPY } from '../_due/due-copy';
import { LEARNERS_COPY as C, STATUS_TONE } from './learners-copy';
import { NOTHING_YET, type LearnerRow } from './model';
import * as S from './styles';
import type { LearnerActions } from './useLearnerActions';

export interface LearnersListProps {
  rows: LearnerRow[];
  busy: boolean;
  /** Left out for someone who only reads. */
  actions?: LearnerActions;
}

function RowAction({ row, actions }: { row: LearnerRow; actions: LearnerActions }): JSX.Element {
  if (row.removed) {
    return (
      <Button
        size="sm"
        variant="tertiary"
        aria-disabled={actions.busy || undefined}
        aria-label={`${C.enrolAgain}: ${row.name}`}
        onClick={() => actions.start(row)}
      >
        {C.enrolAgain}
      </Button>
    );
  }
  const change = { id: 'due', label: DUE_COPY.change, onSelect: () => actions.changeDue(row) };
  const remove = {
    id: 'remove',
    label: C.remove,
    danger: true,
    onSelect: () => actions.start(row),
  };
  return <Menu label={actionsFor(row.name)} items={row.own ? [change, remove] : [remove]} />;
}

const Name = ({ row }: { row: LearnerRow }): JSX.Element => (
  <S.Name>
    {row.name}
    {row.removed ? <Lozenge tone="warning">{C.removed}</Lozenge> : null}
    {row.overdue ? <Lozenge tone="error">{DUE_COPY.overdue}</Lozenge> : null}
  </S.Name>
);

const Progress = ({ row: { progress, completedAt } }: { row: LearnerRow }): JSX.Element => (
  <span>
    {progress}
    {completedAt === null ? null : (
      <>
        {' '}
        <LocalDate iso={completedAt} />
      </>
    )}
  </span>
);

const Caption = ({ row }: { row: LearnerRow }): JSX.Element => (
  <>
    <Progress row={row} />
    {[row.due, `Time spent: ${row.watched}`]
      .filter((part) => part !== null)
      .map((part) => (
        <Fragment key={part}> • {part}</Fragment>
      ))}{' '}
    • Enrolled <LocalDate iso={row.enrolled} />
  </>
);

const COLUMNS: TableColumn<LearnerRow>[] = [
  { key: 'name', header: 'Learner', cell: (row) => <Name row={row} />, pinned: true },
  {
    key: 'progress',
    header: 'Progress',
    cell: (row) => (
      <Lozenge tone={STATUS_TONE[row.status]}>
        <Progress row={row} />
      </Lozenge>
    ),
  },
  { key: 'due', header: 'Due date', cell: (row) => row.due },
  { key: 'watched', header: 'Time spent', cell: (row) => row.watched },
  {
    key: 'active',
    header: 'Last active',
    cell: ({ lastActive }) => (lastActive === null ? NOTHING_YET : <LocalDate iso={lastActive} />),
  },
  { key: 'enrolled', header: 'Enrolled', cell: (row) => <LocalDate iso={row.enrolled} /> },
];

// No column for due dates while nobody shown has one.
const factsFor = (rows: readonly LearnerRow[]): TableColumn<LearnerRow>[] =>
  COLUMNS.filter(({ key }) => key !== 'due' || rows.some((row) => row.due !== null));

const columnsFor = (
  rows: readonly LearnerRow[],
  actions?: LearnerActions,
): TableColumn<LearnerRow>[] =>
  actions
    ? [
        ...factsFor(rows),
        {
          key: 'action',
          header: 'Change',
          hideHeader: true,
          width: 130,
          cell: (row) => <RowAction row={row} actions={actions} />,
        },
      ]
    : factsFor(rows);

/** The learners: a table where there is room, a list of rows on a phone. */
export function LearnersList({ rows, busy, actions }: LearnersListProps): JSX.Element {
  return (
    <>
      <S.WideOnly>
        <Table
          caption={C.table}
          columns={columnsFor(rows, actions)}
          rows={rows}
          getRowId={(row) => row.key}
          busy={busy}
        />
      </S.WideOnly>
      <S.NarrowOnly aria-busy={busy || undefined}>
        <RowList
          aria-label={C.table}
          items={rows.map((row) => ({
            key: row.key,
            title: <Name row={row} />,
            caption: <Caption row={row} />,
            meter: row.share,
            badge: actions ? <RowAction row={row} actions={actions} /> : undefined,
          }))}
        />
      </S.NarrowOnly>
    </>
  );
}
