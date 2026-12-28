import type { JSX } from 'react';
import { CHANGED_MEANWHILE } from '../_copy/reasons';
import { MEANWHILE_COPY } from './form-copy';
import * as S from './styles';
import type { TheirChanges } from './their-changes';

const BY_SOMEONE = { ...MEANWHILE_COPY, said: CHANGED_MEANWHILE };

type Shown = Pick<TheirChanges, 'clashes' | 'hasOthers' | 'mayBeMine'>;

interface ChangedMeanwhileProps {
  /** Null: what is there could not be read. */
  theirs: Shown | null;
  /** What was changed, when it is not a course. */
  lead?: string;
}

/** Nothing but a picture was changed, and that may have been done here. */
const isOnlyMaybeMine = ({ mayBeMine, clashes, hasOthers }: Shown): boolean =>
  mayBeMine === true && clashes.length === 1 && !hasOthers;

function copyFor(theirs: Shown | null) {
  if (!theirs?.mayBeMine) {
    return BY_SOMEONE;
  }
  const said = isOnlyMaybeMine(theirs) ? BY_SOMEONE.changedSince : BY_SOMEONE.said;
  return { ...BY_SOMEONE, said, decide: BY_SOMEONE.decideSince };
}

/** The same field was saved first elsewhere. */
export function ChangedMeanwhile({ theirs, lead }: ChangedMeanwhileProps): JSX.Element {
  const C = copyFor(theirs);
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
