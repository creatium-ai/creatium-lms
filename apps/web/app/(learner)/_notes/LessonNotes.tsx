'use client';

import type { LearnerNote, NotePlace } from '@open-lms/contracts';
import { Button, ChevronDownIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { ActionLink } from '../../admin/_ui/parts';
import { LEARNER_CALLS, useCalls } from '../_course/calls';
import { NOTES_PATH } from '../_ui/routes';
import { NOTES_COPY as C } from './copy';
import { NoteEditor } from './NoteEditor';
import { NoteItem } from './NoteItem';
import * as S from './styles';
import { useLessonNotes } from './use-notes';

interface Writing {
  /** One more for each new field. */
  run: number;
  /** The note that is in the field, so the list does not show it as well. */
  id: string | null;
}

/** The field for the next note. What it wrote joins the list once the field is free again. */
function useWritten(keep: (note: LearnerNote) => void) {
  const [writing, setWriting] = useState<Writing>({ run: 0, id: null });
  const { run } = writing;
  const kept = (note: LearnerNote) => {
    keep(note);
    // The answer can be late: by then another field is there, and this note is in the list.
    setWriting((now) => (now.run === run ? { run, id: note.id } : now));
  };
  const next = () => setWriting((now) => ({ run: now.run + 1, id: null }));
  return { writing, kept, next };
}

type ReadingProps = Pick<ReturnType<typeof useLessonNotes>, 'status' | 'again'>;

/** While the notes of before are on their way. A new one can be written already. */
function Reading({ status, again }: ReadingProps): JSX.Element | null {
  if (status === 'loading') {
    return <S.Small role="status">{C.loading}</S.Small>;
  }
  return status === 'failed' ? (
    <S.Row>
      <S.Small role="alert">{C.notLoaded}</S.Small>
      <Button size="sm" variant="tertiary" onClick={again}>
        {C.again}
      </Button>
    </S.Row>
  ) : null;
}

function NotesPanel(place: NotePlace): JSX.Element {
  const { items, keep, remove, status, again } = useLessonNotes(place);
  const { writing, kept, next } = useWritten(keep);
  const dropped = () => {
    if (writing.id !== null) {
      remove(writing.id);
    }
    next();
  };
  const listed = items.filter(({ id }) => id !== writing.id);
  return (
    <S.Panel>
      <NoteEditor
        key={writing.run}
        place={place}
        autoFocus={writing.run > 0}
        doneLabel={C.more}
        onKept={kept}
        onDone={next}
        onGone={dropped}
      />
      <Reading status={status} again={again} />
      {listed.length === 0 ? null : (
        <S.List>
          {listed.map((note) => (
            <li key={note.id}>
              <NoteItem note={note} onKept={keep} onRemoved={remove} />
            </li>
          ))}
        </S.List>
      )}
      <S.Row>
        <S.Small>{C.onlyYou}</S.Small>
        <ActionLink href={NOTES_PATH}>{C.all}</ActionLink>
      </S.Row>
    </S.Panel>
  );
}

function OwnNotes(place: NotePlace): JSX.Element {
  const [wasOpened, setOpened] = useState(false);
  return (
    <S.Notes
      data-notes
      onToggle={({ currentTarget, target }) => {
        if (target === currentTarget && currentTarget.open) {
          setOpened(true);
        }
      }}
    >
      <summary>
        {C.title}
        <ChevronDownIcon />
      </summary>
      {wasOpened ? <NotesPanel {...place} /> : null}
    </S.Notes>
  );
}

/** The person's own notes on a lesson. An author who only looks at it has none there. */
export function LessonNotes(place: NotePlace): JSX.Element | null {
  // Another lesson begins anew: words written for the one before never go to it.
  const key = place.itemId ?? place.courseId;
  return useCalls() === LEARNER_CALLS ? <OwnNotes key={key} {...place} /> : null;
}
