'use client';

import { PlusIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { SignInWays } from '../../../../../_auth/sign-in-ways';
import { Fold } from '../../../../_ui/Fold';
import { VisuallyHidden } from '../../../../_ui/parts';
import * as C from '../_copy/providers';
import { waysToShow } from '../_state/ways';
import * as S from './styles';

/** Where the ways to sign in are changed, the guide to it, and the short names it asks for. */
export function AddWay({ ways }: { ways: SignInWays }): JSX.Element {
  const shown = waysToShow(ways);
  return (
    <Fold title={C.ADD_TITLE} icon={<PlusIcon size={22} />}>
      <S.Prose>
        <p>{C.WHERE}</p>
        <p>{C.ALSO_THERE}</p>
        <p>
          <a href={C.GUIDE_URL} target="_blank" rel="noopener noreferrer">
            {C.GUIDE}
            <VisuallyHidden> {C.NEW_TAB}</VisuallyHidden>
          </a>
        </p>
      </S.Prose>
      {shown.length > 0 ? (
        <>
          <S.Subhead>{C.NOTES}</S.Subhead>
          <S.Rows aria-label={C.NOTES}>
            {shown.map(({ key, name, note }) => (
              <S.Row key={key}>
                <S.Name>{name}</S.Name>
                <S.Note>{note}</S.Note>
              </S.Row>
            ))}
          </S.Rows>
        </>
      ) : null}
    </Fold>
  );
}
