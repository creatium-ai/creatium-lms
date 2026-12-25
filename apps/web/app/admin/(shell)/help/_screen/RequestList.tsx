'use client';

import { Lozenge } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as S from './styles';
import type { RequestRow } from './view';

const HEADING = 'help-requests';

/** What the company has asked, newest first. Nothing at all until there is a request. */
export function RequestList({ requests }: { requests: readonly RequestRow[] }): JSX.Element | null {
  return requests.length === 0 ? null : (
    <S.Section aria-labelledby={HEADING}>
      <S.SectionTitle id={HEADING}>Your requests</S.SectionTitle>
      <S.Requests component="ul">
        {requests.map(({ id, subject, when, sent }) => (
          <S.Request key={id}>
            <S.RequestWords>
              <S.Subject>{subject}</S.Subject>
              <S.When>{when}</S.When>
            </S.RequestWords>
            {sent ? null : <Lozenge tone="warning">Not sent</Lozenge>}
          </S.Request>
        ))}
      </S.Requests>
    </S.Section>
  );
}
