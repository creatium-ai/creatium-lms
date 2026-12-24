'use client';

import { Lozenge, SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { SignInWays } from '../../../../../_auth/sign-in-ways';
import * as C from '../_copy/providers';
import { waysToShow } from '../_state/ways';
import * as S from './styles';

/**
 * The ways to sign in that are switched on, to read only: they are changed in Keycloak, and the
 * LMS has no rights there. How to change them is in the row under this card.
 */
export function ProvidersCard({ ways }: { ways: SignInWays }): JSX.Element {
  return (
    <SectionCard title={C.TITLE}>
      {ways.kind === 'known' ? (
        <S.ShortRows aria-label={C.LIST_LABEL}>
          {waysToShow(ways).map(({ key, name }) => (
            <S.Row key={key}>
              <S.Name>{name}</S.Name>
              <Lozenge tone="info">{C.ON}</Lozenge>
            </S.Row>
          ))}
        </S.ShortRows>
      ) : (
        <S.Prose>
          <p>{C.UNKNOWN}</p>
        </S.Prose>
      )}
    </SectionCard>
  );
}
