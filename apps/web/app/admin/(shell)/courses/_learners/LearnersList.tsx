'use client';

import {
  AlertIcon,
  ClockIcon,
  CheckIcon,
  ChevronRightIcon,
  Meter,
  RowList,
  toggleRow,
  type TableColumn,
  type TableSelection,
} from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { CalmTable, LastFact, NarrowOnly, Opener, WideOnly } from '../../../_ui/calm-list';
import { endWords } from './dates-copy';
import { LEARNERS_COPY as C } from './learners-copy';
import type { LearnerRow } from './model';
import { isPartWay, standingOf } from './standing';
import * as S from './styles';

export interface LearnersListProps {
  rows: LearnerRow[];
  busy: boolean;
  selection?: TableSelection;
  /** Opens everything else there is to say of a learner, and what can be changed. */
  onOpen: (row: LearnerRow) => void;
}

const SIGNAL = { done: CheckIcon, overdue: ClockIcon, failed: AlertIcon };

/** The bar is for the eye only: the word beside it says the same. */
function Progress({ row }: { row: LearnerRow }): JSX.Element {
  const { word, tone, signal } = standingOf(row);
  const Icon = signal && SIGNAL[signal];
  return (
    <S.Progress data-also={row.renewing || undefined}>
      <S.Word data-tone={tone} data-signal={signal}>
        {Icon ? <Icon size={14} aria-hidden="true" /> : null}
        {word}
      </S.Word>
      {row.renewing ? <S.Also>{C.renewing}</S.Also> : null}
      {isPartWay(row) ? <Meter value={row.share} /> : null}
    </S.Progress>
  );
}

const LastActive = ({ row }: { row: LearnerRow }): JSX.Element => (
  <LastFact>
    {row.lastActiveAt === null ? C.nothingYet : <LocalDate iso={row.lastActiveAt} short dayFirst />}
    <ChevronRightIcon size={16} />
  </LastFact>
);

const DUE: TableColumn<LearnerRow> = { key: 'due', header: C.due, cell: (row) => row.dueInList };

/** "Access ends 14 Jan 2027", for who has an end. */
const endLine = ({ end }: LearnerRow): string | undefined =>
  end?.at ? endWords(end.at, end.ended) : undefined;

const Name = ({ row, onOpen }: { row: LearnerRow; onOpen: LearnersListProps['onOpen'] }) => (
  <>
    <Opener type="button" aria-haspopup="dialog" onClick={() => onOpen(row)}>
      {row.name}
    </Opener>
    {endLine(row) === undefined ? null : <S.End>{endLine(row)}</S.End>}
  </>
);

/** Four at the most. Due dates have no column while nobody shown has one. */
const columnsFor = (
  rows: readonly LearnerRow[],
  onOpen: LearnersListProps['onOpen'],
): TableColumn<LearnerRow>[] => [
  {
    key: 'name',
    header: C.name,
    width: '36%',
    cell: (row) => <Name row={row} onOpen={onOpen} />,
  },
  { key: 'progress', header: C.progress, width: '26%', cell: (row) => <Progress row={row} /> },
  ...(rows.some(({ due }) => due !== null) ? [DUE] : []),
  { key: 'active', header: C.lastActive, cell: (row) => <LastActive row={row} /> },
];

/** The learners: a table where there is room, a list of rows on a phone. A row opens the person. */
export function LearnersList({ rows, busy, onOpen, selection }: LearnersListProps): JSX.Element {
  return (
    <>
      <WideOnly>
        <CalmTable
          // It asks for no more than its words need, so it fits its card on a tablet.
          minWidth={0}
          caption={C.table}
          columns={columnsFor(rows, onOpen)}
          rows={rows}
          getRowId={(row) => row.key}
          getRowLabel={(row) => row.name}
          selection={selection}
          busy={busy}
        />
      </WideOnly>
      <NarrowOnly aria-busy={busy || undefined}>
        <RowList
          aria-label={C.table}
          items={rows.map((row) => ({
            key: row.key,
            title: row.name,
            caption: endLine(row),
            badge: <Progress row={row} />,
            onClick: () => onOpen(row),
            select: selection && {
              label: `Select ${row.name}`,
              checked: selection.selected.includes(row.key),
              unavailable: selection.unavailable?.(row.key),
              onChange: () => selection.onChange(toggleRow(selection.selected, row.key)),
            },
          }))}
        />
      </NarrowOnly>
    </>
  );
}
