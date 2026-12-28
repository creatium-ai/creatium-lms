import type { JSX } from 'react';
import { CHANGED_MEANWHILE } from '../_copy/reasons';
import { MEANWHILE_COPY as C } from './form-copy';
import * as S from './styles';
import type { TheirChanges } from './their-changes';

interface ChangedMeanwhileProps {
  /** Null: what they saved could not be read. */
  theirs: Pick<TheirChanges, 'clashes' | 'hasOthers'> | null;
  /** What was changed, when it is not a course. */
  lead?: string;
}

/** Someone else saved the same field first. */
export function ChangedMeanwhile({
  theirs,
  lead = CHANGED_MEANWHILE,
}: ChangedMeanwhileProps): JSX.Element {
  return (
    <>
      {lead}
      {theirs?.clashes.map((clash) => (
        <S.Theirs key={clash.label}>{C.isNow(clash.label, clash.theirs)}</S.Theirs>
      ))}
      <S.Theirs>{theirs === null ? C.notRead : C.decide}</S.Theirs>
      {theirs?.hasOthers ? <S.Theirs>{C.others}</S.Theirs> : null}
    </>
  );
}
