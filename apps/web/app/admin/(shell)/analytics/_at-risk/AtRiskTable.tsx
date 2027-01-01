'use client';

import { styled } from '@mui/material/styles';
import type { AtRiskLearner } from '@open-lms/contracts';
import { RowList, type TableColumn } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { CalmTable, NarrowOnly, OpenerLink, WideOnly } from '../../../_ui/calm-list';
import { ShellLink } from '../../../_ui/parts';
import { briefDate } from '../../courses/_course/model';
import { reportPath } from '../../courses/_list/areas';
import { AT_RISK_COPY as C, reasonText } from './copy';

const Lines = styled('ul')({
  display: 'grid',
  gap: 2,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  whiteSpace: 'normal',
});
const Course = styled('span')({ display: 'block', whiteSpace: 'normal', overflowWrap: 'anywhere' });

const nameOf = ({ displayName, email }: AtRiskLearner): string => displayName ?? email ?? C.noName;

const Reasons = ({ reasons }: Pick<AtRiskLearner, 'reasons'>): JSX.Element => (
  <Lines>
    {reasons.map((reason) => (
      <li key={reason.kind}>{reasonText(reason)}</li>
    ))}
  </Lines>
);

/** The reason is a column of its own, so no name stands here without one. */
const COLUMNS: TableColumn<AtRiskLearner>[] = [
  {
    key: 'name',
    header: C.name,
    width: '26%',
    cell: (row) => <OpenerLink href={reportPath(row.course)}>{nameOf(row)}</OpenerLink>,
  },
  {
    key: 'course',
    header: C.course,
    width: '32%',
    cell: ({ course }) => <Course>{course.title}</Course>,
  },
  { key: 'due', header: C.due, cell: ({ dueAt }) => briefDate(dueAt) },
  { key: 'why', header: C.why, width: '28%', cell: (row) => <Reasons reasons={row.reasons} /> },
];

const Caption = ({ course, dueAt, reasons }: AtRiskLearner): JSX.Element => (
  <>
    {course.title}, due {briefDate(dueAt)}
    <br />
    {reasons.map(reasonText).join('. ')}
  </>
);

export interface AtRiskTableProps {
  rows: AtRiskLearner[];
  busy: boolean;
}

/** Each person and course with why: a table where there is room, and a list on a phone. */
export function AtRiskTable({ rows, busy }: AtRiskTableProps): JSX.Element {
  return (
    <>
      <WideOnly>
        <CalmTable
          caption={C.table}
          columns={COLUMNS}
          rows={rows}
          getRowId={({ enrolmentId }) => enrolmentId}
          getRowLabel={nameOf}
          busy={busy}
        />
      </WideOnly>
      <NarrowOnly aria-busy={busy || undefined}>
        <RowList
          aria-label={C.table}
          linkComponent={ShellLink}
          items={rows.map((row) => ({
            key: row.enrolmentId,
            title: nameOf(row),
            caption: <Caption {...row} />,
            href: reportPath(row.course),
          }))}
        />
      </NarrowOnly>
    </>
  );
}
