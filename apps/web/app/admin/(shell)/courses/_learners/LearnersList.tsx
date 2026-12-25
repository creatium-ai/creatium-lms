'use client';

import { Button, Lozenge, Menu, RowList, Table, type TableColumn } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { actionsFor } from '../_assigned/assign-copy';
import { DUE_COPY } from '../_due/due-copy';
import { scoresOf } from '../_scores/score-words';
import { Scores } from '../_scores/Scores';
import { LEARNERS_COPY as C, STATUS_TONE } from './learners-copy';
import type { LearnerRow } from './model';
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

const Overdue = (): JSX.Element => <Lozenge tone="error">{DUE_COPY.overdue}</Lozenge>;

const Name = ({ row, overdue }: { row: LearnerRow; overdue: ReactNode }): JSX.Element => (
  <S.Name>
    {row.name}
    {row.removed ? <Lozenge tone="warning">{C.removed}</Lozenge> : null}
    {row.overdue ? overdue : null}
  </S.Name>
);

/** A date like "2 Nov": most are of this year, and a row holds up to four. */
const Day = (props: { iso: string; utc?: boolean }): JSX.Element => <LocalDate brief {...props} />;

const hasDue = ({ dueAt }: LearnerRow): boolean => dueAt !== null;
const hasScore = ({ scores }: LearnerRow): boolean => scores.length > 0;

const progressOf = ({ progress, completedAt }: LearnerRow): ReactNode =>
  completedAt === null ? (
    progress
  ) : (
    <>
      {progress} <Day iso={completedAt} />
    </>
  );

const captionOf = (row: LearnerRow): JSX.Element => (
  <>
    {progressOf(row)}
    {hasScore(row) ? (
      <>
        {' '}
        · <Scores scores={row.scores} title={scoresOf(row.name)} inLine />
      </>
    ) : null}
    {row.dueAt === null || row.completedAt !== null ? null : (
      <>
        {' '}
        · due <Day iso={row.dueAt} utc />
      </>
    )}
    {row.watched === null ? null : ` · Time spent: ${row.watched}`}
  </>
);

/** For the menu; a row with a longer button makes the column wider. */
const MENU_WIDTH = 76;

const NOTHING_YET = 'None';

/** On a tablet the last columns fold: what they say stands under what it belongs to. */
const COLUMNS: TableColumn<LearnerRow>[] = [
  {
    key: 'name',
    header: 'Learner',
    pinned: true,
    cell: (row) => (
      <>
        <Name
          row={row}
          overdue={
            <S.Wide>
              <Overdue />
            </S.Wide>
          }
        />
        <S.Fold>
          Enrolled <Day iso={row.enrolledAt} />
        </S.Fold>
      </>
    ),
  },
  {
    key: 'progress',
    header: 'Progress',
    cell: (row) => <Lozenge tone={STATUS_TONE[row.status]}>{progressOf(row)}</Lozenge>,
  },
  {
    key: 'score',
    header: 'Score',
    cell: (row) => <Scores scores={row.scores} title={scoresOf(row.name)} />,
  },
  {
    key: 'due',
    header: 'Due date',
    cell: (row) => (
      <>
        {row.dueAt === null ? C.noDate : <Day iso={row.dueAt} utc />}
        {row.overdue ? <S.Fold data-late="">{DUE_COPY.overdue}</S.Fold> : null}
      </>
    ),
  },
  { key: 'watched', header: 'Time spent', cell: (row) => row.watched ?? NOTHING_YET },
  {
    key: 'active',
    header: 'Last active',
    cell: (row) => (
      <>
        {row.lastActiveAt === null ? C.notYet : <Day iso={row.lastActiveAt} />}
        {row.watched === null ? null : <S.Fold>{row.watched} spent</S.Fold>}
      </>
    ),
  },
  { key: 'enrolled', header: 'Enrolled', cell: (row) => <Day iso={row.enrolledAt} /> },
];

/** Not everyone has these: there is no column while nobody shown does. */
const SOME_HAVE: Readonly<Record<string, (row: LearnerRow) => boolean>> = {
  due: hasDue,
  score: hasScore,
  watched: (row) => row.watched !== null,
};

const isCrowded = (rows: readonly LearnerRow[]): boolean =>
  rows.some(hasDue) && rows.some(hasScore);

const factsFor = (rows: readonly LearnerRow[]): TableColumn<LearnerRow>[] =>
  COLUMNS.filter(({ key }) => {
    const has = SOME_HAVE[key];
    return has === undefined || rows.some(has);
  });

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
          width: MENU_WIDTH,
          cell: (row) => <RowAction row={row} actions={actions} />,
        },
      ]
    : factsFor(rows);

/** The learners: a table where there is room, a list of rows on a phone. */
export function LearnersList({ rows, busy, actions }: LearnersListProps): JSX.Element {
  return (
    <>
      <S.WideOnly data-crowded={isCrowded(rows) || undefined}>
        <Table
          caption={C.table}
          columns={columnsFor(rows, actions)}
          rows={rows}
          getRowId={(row) => row.key}
          minWidth={S.TABLE_MIN_WIDTH}
          busy={busy}
        />
      </S.WideOnly>
      <S.NarrowOnly aria-busy={busy || undefined}>
        <RowList
          aria-label={C.table}
          items={rows.map((row) => ({
            key: row.key,
            title: <Name row={row} overdue={<Overdue />} />,
            caption: captionOf(row),
            meter: row.share,
            badge: actions ? <RowAction row={row} actions={actions} /> : undefined,
          }))}
        />
      </S.NarrowOnly>
    </>
  );
}
