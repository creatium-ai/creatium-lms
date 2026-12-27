'use client';

import type { JSX } from 'react';
import { useIsClient } from '../../../../../_ui/useIsClient';
import { Card } from '../../../../_ui/parts';
import { byDay, dayName } from '../_copy/days';
import type { AuditRow } from '../_copy/sentence';
import { Record } from './Record';
import * as S from './styles';

export interface RecordListProps {
  rows: readonly AuditRow[];
  /** Other records are on their way; these stay, dimmed. */
  busy: boolean;
}

/** One page of the log, a card for each day on the reader's calendar. */
export function RecordList({ rows, busy }: RecordListProps): JSX.Element {
  const now = useIsClient() ? new Date() : null;
  return (
    <S.Days aria-busy={busy || undefined}>
      {byDay(rows, now ? 'reader' : 'utc').map(({ key, at, records }) => (
        <S.Day key={key}>
          <S.DayName id={`day-${key}`}>{dayName(at, now)}</S.DayName>
          <Card>
            <S.Records aria-labelledby={`day-${key}`}>
              {records.map((row) => (
                <Record key={row.id} row={row} />
              ))}
            </S.Records>
          </Card>
        </S.Day>
      ))}
    </S.Days>
  );
}
