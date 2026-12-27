import type { JSX } from 'react';
import { CHANGED_MEANWHILE } from '../_copy/reasons';
import { MEANWHILE_COPY as C } from './form-copy';
import * as S from './styles';
import type { TheirChanges } from './their-changes';

/** Nothing but a picture was changed, and that may have been done here. */
const isOnlyMaybeMine = ({ mayBeMine, clashes, hasOthers }: TheirChanges): boolean =>
  mayBeMine === true && clashes.length === 1 && !hasOthers;

const decideOn = ({ mayBeMine }: TheirChanges): string => (mayBeMine ? C.decideSince : C.decide);

/** Someone else saved the same field first. Null: what they saved could not be read. */
export function ChangedMeanwhile({ theirs }: { theirs: TheirChanges | null }): JSX.Element {
  return (
    <>
      {theirs && isOnlyMaybeMine(theirs) ? C.changedSince : CHANGED_MEANWHILE}
      {theirs?.clashes.map((clash) => (
        <S.Theirs key={clash.label}>{C.isNow(clash.label, clash.theirs)}</S.Theirs>
      ))}
      <S.Theirs>{theirs === null ? C.notRead : decideOn(theirs)}</S.Theirs>
      {theirs?.hasOthers ? <S.Theirs>{C.others}</S.Theirs> : null}
    </>
  );
}
