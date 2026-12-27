'use client';

import type { JSX } from 'react';
import type { usePictures } from './usePictures';
import type { WritingScreenProps } from './WritingScreen';
import { CHANGED_COPY, STATE_TEXT, WRITE_COPY as C } from './write-copy';
import * as S from './write-styles';

interface SaveNoteProps extends WritingScreenProps {
  pictures: ReturnType<typeof usePictures>;
  /** "Done" was pressed, and not everything could be kept. */
  isStuck: boolean;
  /** Why something else that was asked for did not happen. */
  told: string | null;
}

function statusOf({ writing: { state }, pictures, isStuck, told }: SaveNoteProps) {
  const hint = pictures.isAdding ? C.adding : (pictures.problem ?? told);
  if (isStuck) {
    return { text: state === 'saved' ? C.notKept : STATE_TEXT[state] };
  }
  if (state === 'quiet' || state === 'saved') {
    return { text: hint ?? STATE_TEXT[state] };
  }
  return { text: STATE_TEXT[state], hint: state === 'waiting' ? hint : null };
}

/** One quiet line on whether the words are kept, and what can be done when they are not. */
export function SaveNote(props: SaveNoteProps): JSX.Element {
  const { writing, isStuck, onReread, onLeave } = props;
  const { state, saver } = writing;
  const without = (then: () => void) => () => {
    saver.drop();
    then();
  };
  const { text, hint } = statusOf(props);
  return (
    <S.State>
      <span role="status">{text}</span>
      {hint ? <span>{hint}</span> : null}
      {state === 'changed' ? (
        <>
          <S.Quiet type="button" onClick={without(onReread)}>
            {CHANGED_COPY.theirs}
          </S.Quiet>
          <S.Quiet type="button" onClick={() => void saver.keepMine()}>
            {CHANGED_COPY.mine}
          </S.Quiet>
        </>
      ) : null}
      {isStuck ? (
        <S.Quiet type="button" onClick={without(onLeave)}>
          {C.leave}
        </S.Quiet>
      ) : null}
    </S.State>
  );
}
