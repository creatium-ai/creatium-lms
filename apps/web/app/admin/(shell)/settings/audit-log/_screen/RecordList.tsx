'use client';

import type { JSX } from 'react';
import type { AuditRow } from '../_copy/sentence';
import { DayList } from './DayList';
import { Record } from './Record';

export interface RecordListProps {
  rows: readonly AuditRow[];
  /** Other records are on their way; these stay, dimmed. */
  busy: boolean;
}

/** One page of the log, a card for each day on the reader's calendar. */
export const RecordList = ({ rows, busy }: RecordListProps): JSX.Element => (
  <DayList rows={rows} busy={busy} render={(row) => <Record key={row.id} row={row} />} />
);
