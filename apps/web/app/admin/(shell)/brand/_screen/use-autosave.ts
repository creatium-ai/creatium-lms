import { useEffect, useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { sameLook } from '../../../../_brand/palette';
import type { Choice, Part } from './brand-parts';
import { notSavedOf } from './copy';
import { takenBack, withSaved, type LastChange, type SavesItself } from './last-change';
import type { Message } from './Outcome';
import { sendAll, type OnSaved } from './send-parts';
import { inTurn, type Turn } from './turn';

const OF_LOOK_FIRST = ['look', 'theme'] as const;
const OF_THEME_FIRST = ['theme', 'look'] as const;

/** How long nothing changes before it is saved: a drag through the picker is one save. */
export const SAVE_AFTER_MS = 600;

export interface SaveState {
  /** Where it is said: beside what was changed. */
  of: SavesItself;
  kind: 'saving' | 'saved' | 'undone';
}

/** Why something is not saved. */
export type NotSaved = Partial<Record<SavesItself, NonNullable<Message>>>;

interface Options {
  turn: Turn;
  /** What saves itself and is not saved, as of now. */
  partsNow: () => readonly Part[];
  /** Sends a part unless someone else changed the same since this page last heard. */
  guard: (part: Part) => Part;
  choiceOfBrand: (brand?: Parameters<OnSaved>[1]) => Choice;
  onSaved: OnSaved;
  change: (choice: Partial<Choice>) => void;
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

/** What is not saved, and why. */
function useNotSaved() {
  const [failed, setFailed] = useState<NotSaved>({});
  const now = useRef<NotSaved>({});
  const say = (of: SavesItself, why: NotSaved[SavesItself]) => {
    if (now.current[of] !== why) {
      now.current = { ...now.current, [of]: why };
      setFailed(now.current);
    }
  };
  return { failed, now, say };
}

/** The last saved change, and what is said about saving. */
function useSaveState() {
  const [state, setState] = useState<SaveState | null>(null);
  const notSaved = useNotSaved();
  const last = useRef<LastChange | undefined>(undefined);
  /** What is being changed now. */
  const now = useRef<Pick<LastChange, 'of' | 'visit'>>({ of: 'look', visit: 0 });
  /** Something was saved since it was last said. */
  const sent = useRef(false);
  const saving = (of: SavesItself) => {
    now.current = { ...now.current, of };
    notSaved.say(of, undefined);
    // The very same state while a color is dragged, so nothing is read out again.
    setState((old) => (old?.kind === 'saving' && old.of === of ? old : { of, kind: 'saving' }));
  };
  const settle = () => {
    const kept = last.current;
    const undone = sent.current ? ({ of: now.current.of, kind: 'undone' } as const) : null;
    setState(kept ? { of: kept.of, kind: 'saved' } : undone);
    sent.current = false;
  };
  return { state, notSaved, last, now, sent, saving, settle };
}

type Note = ReturnType<typeof useSaveState>;

/** Sends one part, keeps how to take it back, and says why it failed. */
async function sendPart(
  of: SavesItself,
  part: Part,
  options: Options,
  note: Note,
): Promise<boolean> {
  const { guard, choiceOfBrand, onSaved } = options;
  const { notSaved, last, now, sent } = note;
  // Someone else's change stays until the page is read again, or this is changed once more.
  if (notSaved.now.current[of]?.reload) {
    return true;
  }
  // As it is when this is sent: another change can begin before the answer.
  const { visit } = now.current;
  const result = await sendAll([guard(part)], (one, brand, rest) => {
    const values = [choiceOfBrand(), choiceOfBrand(brand)] as const;
    last.current = withSaved(last.current, { of, visit }, one, values);
    sent.current = true;
    onSaved(one, brand, rest);
  });
  const isFine = result === null || result.kind === 'done';
  notSaved.say(of, isFine ? undefined : notSavedOf(result));
  return result?.kind !== 'unreachable';
}

/** Saves at once. The answer is false when it did not work, or when more was changed meanwhile. */
function useSave(options: Options, note: Note) {
  const leaveStale = useFreshAfterLeaving();
  const wait = useWait();
  const newest = useRef(0);
  const sendBoth = async () => {
    // What was changed last goes last, so that is what Undo takes back.
    const order = note.now.current.of === 'theme' ? OF_LOOK_FIRST : OF_THEME_FIRST;
    for (const of of order) {
      const part = options.partsNow().find((one) => one.of === of);
      if (!part) {
        // Nothing to wait for, so the other one is sent even as the page goes away.
        note.notSaved.say(of, undefined);
      } else if (!(await sendPart(of, part, options, note))) {
        leaveStale();
      }
    }
  };
  const save = async (): Promise<boolean> => {
    wait.stop();
    newest.current += 1;
    const mine = newest.current;
    await inTurn(options.turn, sendBoth);
    // A newer change has its own turn, and says what comes of it.
    if (!wait.isOn() && mine === newest.current) {
      note.settle();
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
  // Only that, so colors a website suggested or that are not saved stay.
  change(of === 'theme' ? { theme: back.theme } : { look: back.look });
}

/** Saves the colors and the theme by themselves, one save at a time and the newest last. */
export function useAutosave(options: Options) {
  const note = useSaveState();
  const { save, wait } = useSave(options, note);
  const { now, saving } = note;
  /** Something changed, and is saved once nothing more changes for a moment. */
  const touch = (of: SavesItself) => {
    saving(of);
    wait.start(() => void save());
  };
  /** What follows is another change, which Undo takes back by itself. */
  const begin = () => {
    now.current = { ...now.current, visit: now.current.visit + 1 };
  };
  const again = (of: SavesItself) => {
    saving(of);
    return save();
  };
  const undo = () => {
    takeBack(note, options);
    void again(now.current.of);
  };
  const flush = () => {
    if (wait.isOn()) {
      void save();
    }
  };
  useSaveOnLeave(flush);
  return {
    state: note.state,
    failed: note.notSaved.failed,
    touch,
    begin,
    save,
    again,
    undo,
    flush,
  };
}

/** A change made just before the page goes away is still sent. */
function useSaveOnLeave(flush: () => void) {
  const latest = useRef(flush);
  useEffect(() => {
    latest.current = flush;
  });
  useEffect(() => () => latest.current(), []);
}
