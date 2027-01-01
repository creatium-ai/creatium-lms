'use client';

import type { JSX } from 'react';
import type { GoogleProblem } from '../../_auth/google-problem';
import { useTexts } from '../../_language/LanguageProvider';
import { ActionLink } from '../_ui/parts';
import type { EntryBrand } from './BrandName';
import { EntryPage } from './EntryPage';
import * as S from './entry-styles';
import { ENTRY_WORDS, GOOGLE_WORDS } from './words';

interface GoogleProblemCardProps {
  brand: EntryBrand;
  reason: GoogleProblem;
  from: string;
  /** Null where companies cannot sign up by themselves. */
  signUpPath: string | null;
}

export function GoogleProblemCard(props: GoogleProblemCardProps): JSX.Element {
  const { brand, reason, from, signUpPath } = props;
  const C = useTexts(ENTRY_WORDS);
  const { back, problems } = useTexts(GOOGLE_WORDS);
  const { title, lead } = problems[reason];
  return (
    <EntryPage brand={brand} label={title} title={title} lead={lead}>
      <S.OneLink>
        <ActionLink href={from}>{back}</ActionLink>
      </S.OneLink>
      {reason === 'no_account' && signUpPath ? (
        <S.Foot>
          {C.noAccount} <S.FootLink href={signUpPath}>{C.signUp}</S.FootLink>
        </S.Foot>
      ) : null}
    </EntryPage>
  );
}
