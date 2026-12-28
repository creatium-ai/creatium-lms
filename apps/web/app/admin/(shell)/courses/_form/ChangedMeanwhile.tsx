import type { JSX } from 'react';
import { CHANGED_MEANWHILE } from '../_copy/reasons';
import { MEANWHILE_COPY, SINCE_ADDED_COPY } from './form-copy';
import * as S from './styles';
import type { TheirChanges } from './their-changes';

const BY_SOMEONE = { ...MEANWHILE_COPY, said: CHANGED_MEANWHILE };

interface ChangedMeanwhileProps {
  /** Null: what is there could not be read. */
  theirs: Pick<TheirChanges, 'clashes' | 'hasOthers'> | null;
  /** Of a course that was just added: the change may be the person's own, made elsewhere. */
  isNew?: boolean;
  /** What was changed, when it is not a course. */
  lead?: string;
}

/** The same field was saved first elsewhere. */
export function ChangedMeanwhile({ theirs, isNew, lead }: ChangedMeanwhileProps): JSX.Element {
  const C = isNew ? SINCE_ADDED_COPY : BY_SOMEONE;
  return (
    <>
      {lead ?? C.said}
      {theirs?.clashes.map((clash) => (
        <S.Theirs key={clash.label}>{C.isNow(clash.label, clash.theirs)}</S.Theirs>
      ))}
      <S.Theirs>{theirs === null ? C.notRead : C.decide}</S.Theirs>
      {theirs?.hasOthers ? <S.Theirs>{C.others}</S.Theirs> : null}
    </>
  );
}
