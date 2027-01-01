'use client';

import { Avatar } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { PlaceLink } from '../../../../_ui/ActivityParts';
import { DayList } from '../../../settings/audit-log/_screen/DayList';
import * as S from '../../../settings/audit-log/_screen/styles';
import { ClockTime } from '../../../settings/audit-log/_screen/When';
import type { LogRow } from './sentence';

/** "Ada Lind completed Burns in First aid", and the time. */
const Step = ({ row }: { row: LogRow }): JSX.Element => (
  <S.Record>
    <span aria-hidden="true">
      <Avatar name={row.who} />
    </span>
    <S.Said>
      <S.Words>
        {row.whoHref === null ? (
          <b>{row.who}</b>
        ) : (
          <S.WhoLink href={row.whoHref}>{row.who}</S.WhoLink>
        )}{' '}
        {row.did}{' '}
        {row.lesson === null ? null : (
          <>
            <b>{row.lesson}</b> in{' '}
          </>
        )}
        <PlaceLink href={row.courseHref}>{row.course}</PlaceLink>
      </S.Words>
      <S.Time>
        <ClockTime at={row.at} />
      </S.Time>
    </S.Said>
  </S.Record>
);

export interface LogListProps {
  rows: readonly LogRow[];
  /** Other steps are on their way; these stay, dimmed. */
  busy: boolean;
}

/** One page of the log, a card for each day on the reader's calendar. */
export const LogList = ({ rows, busy }: LogListProps): JSX.Element => (
  <DayList rows={rows} busy={busy} render={(row) => <Step key={row.id} row={row} />} />
);
