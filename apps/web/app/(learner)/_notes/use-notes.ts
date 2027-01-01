'use client';

import type { LearnerNote, NotePlace } from '@open-lms/contracts';
import { useCallback, useEffect, useState } from 'react';
import { readNotes } from '../_client/notes';

/** With the newest version of each; one that is new comes last. */
export function withNote(notes: readonly LearnerNote[], note: LearnerNote): LearnerNote[] {
  return notes.some(({ id }) => id === note.id)
    ? notes.map((one) => (one.id === note.id && one.version <= note.version ? note : one))
    : [...notes, note];
}

/** A list of notes that hears what is kept and what is deleted. */
export function useNoteList(first: readonly LearnerNote[]) {
  const [items, setItems] = useState(first);
  const keep = useCallback((note: LearnerNote) => setItems((now) => withNote(now, note)), []);
  const remove = useCallback(
    (id: string) => setItems((now) => now.filter((one) => one.id !== id)),
    [],
  );
  return { items, keep, remove };
}

/** The person's notes on one lesson, read when they open them. */
export function useLessonNotes({ courseId, itemId }: NotePlace) {
  const { items, keep, remove } = useNoteList([]);
  const [status, setStatus] = useState<'loading' | 'failed' | 'ready'>('loading');
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    let isCurrent = true;
    void readNotes(itemId === undefined ? { courseId } : { courseId, itemId }).then((result) => {
      if (isCurrent && result.ok) {
        result.data.items.forEach(keep);
      }
      if (isCurrent) {
        setStatus(result.ok ? 'ready' : 'failed');
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [courseId, itemId, keep, asked]);
  const again = () => {
    setStatus('loading');
    setAsked((times) => times + 1);
  };
  return { items, keep, remove, status, again };
}
