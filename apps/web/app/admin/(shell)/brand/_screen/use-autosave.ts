import { useEffect, useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { sameLook } from '../../../../_brand/palette';
import type { Choice, Part } from './brand-parts';
import type { BrandResult } from './change';
import { notSavedOf } from './copy';
import { takenBack, withSaved, type LastChange, type SavesItself } from './last-change';
import type { Message } from './Outcome';
import { sendAll, type OnSaved } from './send-parts';
import { inTurn, type Turn } from './turn';

/** How long nothing changes before it is saved: a drag through the picker is one save. */
export const SAVE_AFTER_MS = 600;

export interface SaveState {
  /** Where it is said: beside what was changed. */
  of: SavesItself;
  kind: 'saving' | 'saved' | 'undone' | 'failed';
  message?: NonNullable<Message>;
}

interface Options {
  turn: Turn;
  /** What saves itself and is not saved, as of now. */
  partsNow: () => readonly Part[];
  /** Sends a part unless someone else changed the same since this page last heard. */
  guard: (parts: readonly Part[]) => readonly Part[];
  choiceOfBrand: (brand?: Parameters<OnSaved>[1]) => Choice;
  onSaved: OnSaved;
  change: (choice: Pick<Choice, 'look' | 'theme'>) => void;
}

/** A wait that starts over with every change. */
function useWait() {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stop = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
  };
  const start = (then: () => void) => {
    stop();
    timer.current = setTimeout(then, SAVE_AFTER_MS);
  };
  return { stop, start, isOn: () => timer.current !== undefined };
}

/** The last saved change, and what is said about saving. */
function useSaveState() {
  const [state, setState] = useState<SaveState | null>(null);
  const last = useRef<LastChange | undefined>(undefined);
  /** What is being changed now. */
  const now = useRef<Pick<LastChange, 'of' | 'visit'>>({ of: 'look', visit: 0 });
  const saving = () => {
    const { of } = now.current;
    // The very same state while a color is dragged, so nothing is read out again.
    setState((old) => (old?.kind === 'saving' && old.of === of ? old : { of, kind: 'saving' }));
  };
  const settle = (sent: boolean) => {
    const { of } = now.current;
    const kept = last.current;
    const undone = sent ? ({ of, kind: 'undone' } as const) : null;
    setState(kept ? { of: kept.of, kind: 'saved' } : undone);
  };
  const failed = (result: Exclude<BrandResult, { kind: 'done' }>) =>
    setState({ of: now.current.of, kind: 'failed', message: notSavedOf(result) });
  return { state, last, now, saving, settle, failed };
}

type Note = ReturnType<typeof useSaveState>;

/** Sends what is not saved, and keeps how to take it back. */
function senderOf({ partsNow, guard, choiceOfBrand, onSaved }: Options, { now, last }: Note) {
  return () => {
    // As it is when this is sent: another change can begin before the answer.
    const change = now.current;
    return sendAll(guard(partsNow()), (part, brand, sent) => {
      const values = [choiceOfBrand(), choiceOfBrand(brand)] as const;
      last.current = withSaved(last.current, change, part, values);
      onSaved(part, brand, sent);
    });
  };
}

/** Saves at once. The answer is false when it did not work, or when more was changed meanwhile. */
function useSave(options: Options, note: Note) {
  const leaveStale = useFreshAfterLeaving();
  const wait = useWait();
  const say = (result: BrandResult | null) => {
    if (result === null || result.kind === 'done') {
      note.settle(result !== null);
    } else {
      note.failed(result);
    }
  };
  const save = async (): Promise<boolean> => {
    wait.stop();
    const result = await inTurn(options.turn, senderOf(options, note));
    if (result?.kind === 'unreachable') {
      leaveStale();
    }
    // A newer change has its own turn, and says what comes of it.
    if (!wait.isOn()) {
      say(result);
    }
    return options.partsNow().length === 0;
  };
  return { save, wait };
}

/** Takes back the last change that is still in use as it was saved here. */
function takeBack({ last, now }: Note, { choiceOfBrand, change }: Options): void {
  if (!last.current) {
    return;
  }
  const { of, visit } = last.current;
  const inUse = choiceOfBrand();
  const back = takenBack(last.current, inUse);
  now.current = { of, visit };
  if (back.theme === inUse.theme && sameLook(back.look, inUse.look)) {
    last.current = undefined;
  }
  change(back);
}

/** Saves the colors and the theme by themselves, one save at a time and the newest last. */
export function useAutosave(options: Options) {
  const note = useSaveState();
  const { save, wait } = useSave(options, note);
  const { now, saving } = note;
  /** Something changed, and is saved once nothing more changes for a moment. */
  const touch = (of: SavesItself) => {
    now.current = { ...now.current, of };
    saving();
    wait.start(() => void save());
  };
  /** What follows is another change, which Undo takes back by itself. */
  const begin = () => {
    now.current = { ...now.current, visit: now.current.visit + 1 };
  };
  const again = () => {
    saving();
    return save();
  };
  const undo = () => {
    takeBack(note, options);
    void again();
  };
  const flush = () => {
    if (wait.isOn()) {
      void save();
    }
  };
  useSaveOnLeave(flush);
  return { state: note.state, touch, begin, save, again, undo, flush };
}

/** A change made just before the page goes away is still sent. */
function useSaveOnLeave(flush: () => void) {
  const latest = useRef(flush);
  useEffect(() => {
    latest.current = flush;
  });
  useEffect(() => () => latest.current(), []);
}
