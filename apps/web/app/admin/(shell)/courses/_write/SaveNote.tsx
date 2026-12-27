'use client';

import type { JSX } from 'react';
import type { usePictures } from './usePictures';
import type { WritingScreenProps } from './WritingScreen';
import {
  CHANGED_COPY,
  renamedText,
  STATE_TEXT,
  WRITE_COPY as C,
  type SaveState,
} from './write-copy';
import * as S from './write-styles';

interface SaveNoteProps extends WritingScreenProps {
  pictures: ReturnType<typeof usePictures>;
  /** "Done" was pressed, and not everything could be kept. */
  isStuck: boolean;
}

const CALM: ReadonlySet<SaveState> = new Set(['quiet', 'saved']);

interface Status {
  text: string;
  hint?: string | null;
  /** It holds a name that someone typed, which can be long. */
  isNamed?: boolean;
}

function statusOf(props: SaveNoteProps): Status {
  const { writing, renamed, meanwhile, pictures, isStuck } = props;
  const { state } = writing;
  const hint = pictures.isAdding ? C.adding : pictures.problem;
  const isCalm = CALM.has(state);
  if (isCalm && renamed) {
    return { text: renamedText(renamed.title), isNamed: true };
  }
  if (meanwhile) {
    return { text: meanwhile };
  }
  if (isStuck) {
    return { text: isCalm ? C.notKept : STATE_TEXT[state] };
  }
  if (isCalm) {
    return { text: hint ?? STATE_TEXT[state] };
  }
  return { text: STATE_TEXT[state], hint: state === 'waiting' ? hint : null };
}

const without =
  ({ saver }: SaveNoteProps['writing'], then: () => void) =>
  () => {
    saver.drop();
    then();
  };

/** Whose is kept, when someone else changed the words meanwhile, or the name of the page. */
function choicesOf({ writing, renamed, onReread }: SaveNoteProps) {
  const { state, saver, setTitle } = writing;
  if (state === 'changed') {
    return { theirs: without(writing, onReread), mine: () => void saver.keepMine() };
  }
  if (!renamed) {
    return null;
  }
  const theirs = () => {
    setTitle(renamed.title);
    renamed.settle(renamed.title);
  };
  return { theirs, mine: () => renamed.settle() };
}

/** One quiet line on whether the words are kept, and what can be done when they are not. */
export function SaveNote(props: SaveNoteProps): JSX.Element {
  const { writing, isStuck, onLeave } = props;
  const { text, hint, isNamed } = statusOf(props);
  const choices = choicesOf(props);
  return (
    <S.State>
      {/* One element throughout, so that a screen reader hears every change of it. */}
      <S.Note role="status" title={isNamed ? text : undefined} data-named={isNamed}>
        {text}
      </S.Note>
      {hint ? <span>{hint}</span> : null}
      {choices ? (
        <>
          <S.Quiet type="button" onClick={choices.theirs}>
            {CHANGED_COPY.theirs}
          </S.Quiet>
          <S.Quiet type="button" onClick={choices.mine}>
            {CHANGED_COPY.mine}
          </S.Quiet>
        </>
      ) : null}
      {isStuck ? (
        <S.Quiet type="button" onClick={without(writing, onLeave)}>
          {C.leave}
        </S.Quiet>
      ) : null}
    </S.State>
  );
}
