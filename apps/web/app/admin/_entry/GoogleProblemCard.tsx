'use client';

import type { JSX } from 'react';
import type { GoogleProblem } from '../../_auth/google-problem';
import { ActionLink } from '../_ui/parts';
import type { EntryBrand } from './BrandName';
import { ENTRY_COPY as C, GOOGLE_COPY } from './copy';
import { EntryPage } from './EntryPage';
import * as S from './entry-styles';

interface GoogleProblemCardProps {
  brand: EntryBrand;
  reason: GoogleProblem;
  from: string;
  /** Null where companies cannot sign up by themselves. */
  signUpPath: string | null;
}

export function GoogleProblemCard(props: GoogleProblemCardProps): JSX.Element {
  const { brand, reason, from, signUpPath } = props;
  const { title, lead } = GOOGLE_COPY.problems[reason];
  return (
    <EntryPage brand={brand} label={title} title={title} lead={lead}>
      <S.OneLink>
        <ActionLink href={from}>{GOOGLE_COPY.back}</ActionLink>
      </S.OneLink>
      {reason === 'no_account' && signUpPath ? (
        <S.Foot>
          {C.noAccount} <S.FootLink href={signUpPath}>{C.signUp}</S.FootLink>
        </S.Foot>
      ) : null}
    </EntryPage>
  );
}
