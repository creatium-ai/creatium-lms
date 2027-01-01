'use client';

import type { LearnerNote } from '@open-lms/contracts';
import { Button, ConfirmDialog } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { clockText } from '../_courses/course-row';
import { atText, goToText, NOTES_COPY as C } from './copy';
import { useMoments } from './moments';
import { NoteEditor } from './NoteEditor';
import * as S from './styles';
import { useRemoving } from './use-removing';

export interface NoteItemProps {
  note: LearnerNote;
  /** Where it was written, for a list of more than one lesson. */
  from?: ReactNode;
  onKept: (note: LearnerNote) => void;
  onRemoved: (id: string) => void;
}

const QUIET = 'tertiary';

/** Beside its video a press goes there. Anywhere else it is only said. */
function At({ seconds }: { seconds: number }): JSX.Element {
  const moments = useMoments();
  const clock = clockText(seconds);
  return moments === null ? (
    <S.Small>{atText(clock)}</S.Small>
  ) : (
    <S.Moment type="button" aria-label={goToText(clock)} onClick={() => moments.goTo(seconds)}>
      {clock}
    </S.Moment>
  );
}

interface ReadProps extends NoteItemProps {
  onEdit: () => void;
  /** The field that stood here was closed, and had the focus. */
  takesFocus: boolean;
}

function ReadNote({ note, from, onKept, onRemoved, onEdit, takesFocus }: ReadProps): JSX.Element {
  const edit = useRef<HTMLButtonElement>(null);
  const removing = useRemoving(note, { onKept, onRemoved });
  useEffect(() => {
    if (takesFocus) {
      edit.current?.focus();
    }
  }, [takesFocus]);
  return (
    <S.Note>
      {from}
      {note.atSeconds === null ? null : <At seconds={note.atSeconds} />}
      <S.Words>{note.text}</S.Words>
      <S.Row>
        <Button ref={edit} size="sm" variant={QUIET} edge="start" onClick={onEdit}>
          {C.edit}
        </Button>
        <Button size="sm" variant={QUIET} onClick={removing.ask}>
          {C.remove}
        </Button>
        <S.Small role="status">{removing.problem}</S.Small>
      </S.Row>
      <ConfirmDialog
        open={removing.isAsked}
        tone="danger"
        title={C.ask}
        message={C.askMore}
        confirmLabel={C.remove}
        cancelLabel={C.keep}
        loading={removing.busy}
        onConfirm={() => void removing.remove()}
        onClose={removing.cancel}
      />
    </S.Note>
  );
}

/** One kept note, to read, change or delete. */
export function NoteItem(props: NoteItemProps): JSX.Element {
  const { note, onKept, onRemoved } = props;
  const [shown, setShown] = useState<'first' | 'editing' | 'again'>('first');
  return shown === 'editing' ? (
    <NoteEditor
      note={note}
      autoFocus
      doneLabel={C.done}
      onKept={onKept}
      onDone={() => setShown('again')}
      onGone={() => onRemoved(note.id)}
    />
  ) : (
    <ReadNote {...props} takesFocus={shown === 'again'} onEdit={() => setShown('editing')} />
  );
}
