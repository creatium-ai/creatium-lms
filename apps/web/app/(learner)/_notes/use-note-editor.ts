'use client';

import type { LearnerNote, NotePlace } from '@open-lms/contracts';
import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { useCloseWarning } from '../../_ui/useCloseWarning';
import { changeNote, createNote, readNote } from '../_client/notes';
import { useMoments } from './moments';
import type { SaveStatus } from './note-draft';
import { NoteSaver } from './note-saver';
import type { SaverView } from './saver-calls';

export interface EditorProps {
  /** Where a new note goes. */
  place?: NotePlace;
  /** The note that is changed. None for a new one. */
  note?: LearnerNote;
  /** Hears each version that is kept, also after the field is gone. */
  onKept: (note: LearnerNote) => void;
  /** The field is not needed any more. */
  onDone: () => void;
  /** The note was deleted elsewhere, and stays so. */
  onGone: () => void;
}

const CALLS = { create: createNote, change: changeNote, read: readNote };
const SETTLED: ReadonlySet<SaveStatus> = new Set(['idle', 'saved', 'empty']);

/** Saves while the person writes, and once more when they look away or leave. */
function useSaver({ place, note, onKept }: EditorProps): [SaverView, NoteSaver] {
  const [saver] = useState(() => new NoteSaver(place ?? null, note ?? null, CALLS, onKept));
  const view = useSyncExternalStore(saver.subscribe, saver.view, saver.view);
  useEffect(() => {
    saver.stay();
    const flush = () => saver.flush();
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
      saver.leave();
    };
  }, [saver]);
  // What only waits for its time is sent while the page closes, but not words behind a request.
  const isLost = !SETTLED.has(view.status) && view.status !== 'saving';
  useCloseWarning(view.behind || isLost);
  return [view, saver];
}

type SetMoment = Dispatch<SetStateAction<number | null>>;

/** The moment of a new note is the one at which the person began to write it. */
function useWriting(saver: NoteSaver, view: SaverView, offered: number | null, offer: SetMoment) {
  const moments = useMoments();
  return (text: string) => {
    const { draft, note } = view;
    const begins = note === null && draft.text.trim() === '';
    const atSeconds = begins ? (moments?.now() ?? null) : draft.atSeconds;
    if (begins && atSeconds !== offered) {
      offer(atSeconds);
    }
    saver.write({ text, atSeconds });
  };
}

/** Closes the field once its words are kept, and not before. */
function useClosing(saver: NoteSaver, status: SaveStatus, onDone: () => void): () => void {
  const [isClosing, setClosing] = useState(false);
  const done = useEffectEvent(onDone);
  const isReady = isClosing && SETTLED.has(status);
  useEffect(() => {
    if (isReady) {
      done();
    }
  }, [isReady]);
  return () => {
    setClosing(true);
    saver.flush();
  };
}

export function useNoteEditor(props: EditorProps) {
  const [view, saver] = useSaver(props);
  /** Kept while the box beside it is off, so that it can be put back. */
  const [moment, setMoment] = useState(props.note?.atSeconds ?? null);
  const write = useWriting(saver, view, moment, setMoment);
  const close = useClosing(saver, view.status, props.onDone);
  const withMoment = (isOn: boolean) =>
    saver.write({ ...view.draft, atSeconds: isOn ? moment : null });
  return { view, saver, moment, write, close, withMoment };
}

export type NoteEditing = ReturnType<typeof useNoteEditor>;
