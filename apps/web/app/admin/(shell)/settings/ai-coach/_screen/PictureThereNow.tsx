'use client';

import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { COPY } from './copy';
import * as S from './styles';
import type { AiCoachDraft } from './use-ai-coach';

interface PictureThereNowProps {
  coach: AiCoachDraft;
  /** Both answers take the buttons away, so the focus needs another place. */
  onAnswer: () => void;
}

/** The picture that someone else set meanwhile, with the choice to leave it or to go on. */
export function PictureThereNow({ coach, onAnswer }: PictureThereNowProps): JSX.Element | null {
  const { theirs, busy, save, keepTheirs } = coach;
  if (theirs === null) {
    return null;
  }
  const after = (answer: () => void) => () => {
    onAnswer();
    answer();
  };
  return (
    <S.ThereNow role="group" aria-label={COPY.thereNow}>
      {theirs.picture === null ? null : <img src={theirs.picture} alt="" />}
      <S.ThereNowText>
        <strong>{COPY.thereNow}</strong>
        {theirs.picture === null ? <S.Small>{COPY.noneNow}</S.Small> : null}
      </S.ThereNowText>
      <S.PictureButtons>
        <Button variant="secondary" size="sm" disabled={busy} onClick={after(keepTheirs)}>
          {COPY.keepTheirs}
        </Button>
        <Button size="sm" disabled={busy} onClick={after(() => void save())}>
          {theirs.isRemoval ? COPY.removeAnyway : COPY.replaceAnyway}
        </Button>
      </S.PictureButtons>
    </S.ThereNow>
  );
}
