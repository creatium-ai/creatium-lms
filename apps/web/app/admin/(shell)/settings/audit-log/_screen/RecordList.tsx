'use client';

import type { AuditEvent } from '@open-lms/contracts';
import type { JSX } from 'react';
import { Card } from '../../../../_ui/parts';
import { CAPTION } from '../_copy/screen';
import { DoneTo, Face, WhoDid, type Known } from './RecordParts';
import * as S from './styles';
import { When } from './When';

export interface RecordListProps {
  records: readonly AuditEvent[];
  known: Known;
  /** Other records are on their way; these stay, dimmed. */
  busy: boolean;
}

/** One page of the log, a calm row each: who did what on the left, when on the right. */
export function RecordList({ records, known, busy }: RecordListProps): JSX.Element {
  return (
    <Card>
      <S.Records aria-label={CAPTION} aria-busy={busy || undefined}>
        {records.map((record) => (
          <S.Record key={record.id}>
            <Face party={record.actor} />
            <S.Said>
              <div>
                <WhoDid record={record} known={known} />
                <DoneTo record={record} known={known} />
              </div>
              <S.Time>
                <When at={record.at} />
              </S.Time>
            </S.Said>
          </S.Record>
        ))}
      </S.Records>
    </Card>
  );
}
