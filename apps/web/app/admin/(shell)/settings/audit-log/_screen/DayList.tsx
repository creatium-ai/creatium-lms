'use client';

import type { JSX } from 'react';
import { useIsClient } from '../../../../../_ui/useIsClient';
import { Card } from '../../../../_ui/parts';
import { byDay, dayName } from '../_copy/days';
import * as S from './styles';

export interface DayListProps<T extends { at: string }> {
  rows: readonly T[];
  /** Other rows are on their way; these stay, dimmed. */
  busy: boolean;
  /** One row, with its key. */
  render: (row: T) => JSX.Element;
}

/** What happened, a card for each day on the reader's calendar. */
export function DayList<T extends { at: string }>(props: DayListProps<T>): JSX.Element {
  const { rows, busy, render } = props;
  const now = useIsClient() ? new Date() : null;
  return (
    <S.Days aria-busy={busy || undefined}>
      {byDay(rows, now ? 'reader' : 'utc').map(({ key, at, records }) => (
        <S.Day key={key}>
          <S.DayName id={`day-${key}`}>{dayName(at, now)}</S.DayName>
          <Card>
            <S.Records aria-labelledby={`day-${key}`}>{records.map(render)}</S.Records>
          </Card>
        </S.Day>
      ))}
    </S.Days>
  );
}
