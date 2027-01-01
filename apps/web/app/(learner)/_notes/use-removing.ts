'use client';

import type { LearnerNote } from '@open-lms/contracts';
import { useState } from 'react';
import { deleteNote, readNote } from '../_client/notes';
import { NOTES_COPY as C } from './copy';

interface Heard {
  onKept: (note: LearnerNote) => void;
  onRemoved: (id: string) => void;
}

/** Deletes a note as it is on the page. With other words by now, it shows those first. */
export function useRemoving(note: LearnerNote, { onKept, onRemoved }: Heard) {
  const [isAsked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const changed = async () => {
    const now = await readNote(note.id);
    if (now.ok) {
      onKept(now.data);
      setProblem(C.changedFirst);
    } else {
      setProblem(C.notRemoved);
    }
  };
  const remove = async () => {
    setBusy(true);
    const result = await deleteNote(note);
    if (result.ok || result.failure.status === 404) {
      onRemoved(note.id);
      return;
    }
    if (result.failure.status === 409) {
      await changed();
    } else {
      setProblem(C.notRemoved);
    }
    setBusy(false);
    setAsked(false);
  };
  const ask = () => {
    setProblem('');
    setAsked(true);
  };
  return { isAsked, busy, problem, ask, cancel: () => setAsked(false), remove };
}
