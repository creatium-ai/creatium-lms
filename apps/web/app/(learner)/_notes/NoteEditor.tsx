'use client';

import { Button, Checkbox, Notice, TextArea } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { clockText } from '../_courses/course-row';
import { atText, NOTES_COPY as C, STATUS_TEXT, tooLongText } from './copy';
import * as S from './styles';
import { useNoteEditor, type EditorProps, type NoteEditing } from './use-note-editor';

const QUIET = 'tertiary';

/** Two sets of words for one note. Nothing is sent until the person chose. */
function Changed({ view, saver }: NoteEditing): JSX.Element | null {
  return view.theirs === null ? null : (
    <Notice tone="warning" role="alert">
      {C.changed} {C.there}
      <S.Words>{view.theirs.text}</S.Words>
      <S.Row>
        <Button size="sm" variant="secondary" onClick={() => saver.keepBoth()}>
          {C.both}
        </Button>
        <Button size="sm" variant={QUIET} onClick={() => saver.useTheirs()}>
          {C.theirs}
        </Button>
      </S.Row>
    </Notice>
  );
}

function Deleted({ saver, onGone }: NoteEditing & Pick<EditorProps, 'onGone'>): JSX.Element {
  const letGo = () => {
    // First, or leaving the field would save the words after all.
    saver.letGo();
    onGone();
  };
  return (
    <Notice tone="warning" role="alert">
      {STATUS_TEXT.deleted}
      <S.Row>
        <Button size="sm" variant="secondary" onClick={() => saver.saveAgain()}>
          {C.saveAgain}
        </Button>
        <Button size="sm" variant={QUIET} onClick={letGo}>
          {C.letGo}
        </Button>
      </S.Row>
    </Notice>
  );
}

const statusText = ({ status }: NoteEditing['view']): string =>
  status === 'too_long' || status === 'changed' || status === 'deleted' ? '' : STATUS_TEXT[status];

interface NoteEditorProps extends EditorProps {
  doneLabel: string;
  autoFocus?: boolean;
}

/** A field that saves itself, with the moment of the video it is about. */
export function NoteEditor({ doneLabel, autoFocus, ...props }: NoteEditorProps): JSX.Element {
  const editing = useNoteEditor(props);
  const { view, moment } = editing;
  const { draft, status, note } = view;
  const isWritten = draft.text.trim() !== '';
  return (
    <S.Note>
      <TextArea
        aria-label={C.field}
        placeholder={C.placeholder}
        rows={2}
        value={draft.text}
        autoFocus={autoFocus}
        error={status === 'too_long' ? tooLongText(draft.text.length) : undefined}
        onChange={(event) => editing.write(event.target.value)}
      />
      {moment !== null && isWritten ? (
        <Checkbox
          label={atText(clockText(moment))}
          checked={draft.atSeconds !== null}
          onChange={editing.withMoment}
        />
      ) : null}
      <Changed {...editing} />
      {status === 'deleted' ? <Deleted {...editing} onGone={props.onGone} /> : null}
      <S.Row>
        <S.Small role="status">{statusText(view)}</S.Small>
        {note === null ? null : (
          <Button size="sm" variant={QUIET} onClick={editing.close}>
            {doneLabel}
          </Button>
        )}
      </S.Row>
    </S.Note>
  );
}
