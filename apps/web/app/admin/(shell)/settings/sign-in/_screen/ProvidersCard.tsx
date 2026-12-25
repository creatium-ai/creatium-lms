'use client';

import { KeyIcon, Lozenge } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { SignInWays } from '../../../../../_auth/sign-in-ways';
import { Fold } from '../../../../_ui/Fold';
import * as C from '../_copy/providers';
import { NOT_LOADED } from '../_copy/screen';
import { waysToShow } from '../_state/ways';
import * as S from './styles';

/**
 * The ways to sign in that are switched on, to read only: they are changed in Keycloak, and the
 * LMS has no rights there. How to change them is in the last row of the card.
 */
export function ProvidersCard({ ways }: { ways: SignInWays }): JSX.Element {
  const shown = waysToShow(ways);
  const unread = ways.kind === 'unknown';
  return (
    <Fold
      title={C.TITLE}
      icon={<KeyIcon size={22} />}
      state={unread ? NOT_LOADED : C.countText(shown.length)}
      alert={unread}
    >
      {unread ? (
        <S.Prose>
          <p>{C.UNKNOWN}</p>
        </S.Prose>
      ) : (
        <S.ShortRows aria-label={C.LIST_LABEL}>
          {shown.map(({ key, name }) => (
            <S.Row key={key}>
              <S.Name>{name}</S.Name>
              <Lozenge tone="info">{C.ON}</Lozenge>
            </S.Row>
          ))}
        </S.ShortRows>
      )}
    </Fold>
  );
}
