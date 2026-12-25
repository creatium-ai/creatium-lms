'use client';

import type { BrandLook, LearnerThemeId, PictureBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { BrandView, PictureKind } from '../../../../_api/brand';
import { sameLook } from '../../../../_brand/palette';
import {
  choiceOf,
  lookFor,
  partsOf,
  sendAll,
  type Choice,
  type OnSaved,
  type Part,
  type Picked,
} from './brand-parts';
import { COPY, wordsFor } from './copy';
import type { Message } from './Outcome';
import type { PartOf } from './unpublished';
import { shrinkFor } from './shrink';
import { whyNot } from './why-not';

/** What was changed here and not saved. */
export interface Unsaved {
  /** Null while the colors are those in use. */
  look: BrandLook | null;
  pictures: Picked;
}

export interface BrandDraft {
  look: BrandLook;
  theme: LearnerThemeId;
  /** What the page shows: the picture just chosen, else the one in use. */
  pictures: Record<PictureKind, string | null>;
  changed: boolean;
  /** What was changed here and not published. */
  changes: readonly PartOf[];
  /** The theme learners see now. */
  liveTheme: LearnerThemeId;
  unsaved: Unsaved;
  busy: boolean;
  message: Message;
  /** Going back to the color in use brings back the accent in use with it. */
  setColor: (mainColor: string) => void;
  setTheme: (theme: LearnerThemeId) => void;
  pick: (kind: PictureKind, file: File) => Promise<void>;
  /** Once every picture chosen is read. False when one could not be. */
  settled: () => Promise<boolean>;
  remove: (kind: PictureKind) => void;
  /** True once nothing is left to save. */
  publish: () => Promise<boolean>;
  /** Forgets what was changed here and not saved. */
  reset: () => void;
  /** The same, and says so. */
  undo: () => void;
  /** Goes on with changes from before a reload. */
  putBack: (unsaved: Unsaved) => void;
}

const addressOf = (picked: PictureBody | null): string | null =>
  picked && `data:${picked.contentType};base64,${picked.data}`;

function shown(kind: PictureKind, picked: Picked, saved: BrandView): string | null {
  const own = picked[kind];
  return own === undefined ? saved[kind] : addressOf(own);
}

const picturesOf = (picked: Picked, saved: BrandView): BrandDraft['pictures'] => ({
  logo: shown('logo', picked, saved),
  background: shown('background', picked, saved),
  signIn: shown('signIn', picked, saved),
  adminHome: shown('adminHome', picked, saved),
});

type Say = (message: Message) => void;

/** The pictures chosen here. Reading a large one takes seconds, and more can happen meanwhile. */
function usePictures(say: Say) {
  const [picked, setPicked] = useState<Picked>({});
  // As it is now, also for a click made before the last picture was read.
  const now = useRef<Picked>({});
  const reading = useRef(new Set<Promise<boolean>>());
  const round = useRef(0);
  const change = (next: Picked) => {
    now.current = next;
    setPicked(next);
  };
  const put = (kind: PictureKind, body: PictureBody | null | undefined) =>
    change({ ...now.current, [kind]: body });
  const read = async (kind: PictureKind, file: File): Promise<boolean> => {
    const started = round.current;
    say(null);
    const body = await shrinkFor(kind, file);
    const problem = body ? null : await whyNot(file);
    if (started !== round.current) {
      return true;
    }
    if (problem) {
      say({ tone: 'failed', text: COPY[problem] });
    } else {
      put(kind, body);
    }
    return !problem;
  };
  const pick = async (kind: PictureKind, file: File) => {
    const job = read(kind, file);
    reading.current.add(job);
    await job;
    reading.current.delete(job);
  };
  const settled = async () => (await Promise.all(reading.current)).every(Boolean);
  const clear = () => {
    round.current += 1;
    change({});
  };
  return { picked, now, change, put, pick, settled, clear };
}

/** The colors and the theme chosen here. */
function useChoice(first: Choice, say: Say) {
  const [choice, setChoice] = useState(first);
  const edit = (change: Partial<Choice>) => {
    say(null);
    setChoice((before) => ({ ...before, ...change }));
  };
  return { choice, setChoice, edit };
}

/** Sends the changes and tells what came of it. */
function usePublish(setMessage: Say, partsNow: () => readonly Part[], onSaved: OnSaved) {
  const [busy, setBusy] = useState(false);
  const publish = async (): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    let someSaved = false;
    const result = await sendAll(partsNow(), (part, brand) => {
      someSaved = true;
      onSaved(part, brand);
    });
    setBusy(false);
    if (result?.kind === 'done') {
      setMessage({ tone: 'done', text: COPY.published });
    } else if (result) {
      setMessage({
        tone: 'failed',
        text: wordsFor(result, someSaved),
        reload: result.kind === 'company_changed',
        unsure: result.kind === 'unreachable',
      });
    }
    return result === null || result.kind === 'done';
  };
  return { busy, publish };
}

type Waiting = Pick<BrandDraft, 'changes' | 'changed' | 'liveTheme' | 'unsaved'>;

/** What was changed here and is not live, beside what is. */
function waiting(choice: Choice, inUse: Choice, pictures: Picked): Waiting {
  const changes = partsOf(choice, inUse, pictures).map(({ of }) => of);
  const look = sameLook(choice.look, inUse.look) ? null : choice.look;
  return {
    changes,
    changed: changes.length > 0,
    liveTheme: inUse.theme,
    unsaved: { look, pictures },
  };
}

/**
 * The brand in use, what was changed here and not published, and what came of publishing.
 * `fallback` is the theme learners see while none was picked.
 */
export function useBrand(current: BrandView, fallback: LearnerThemeId): BrandDraft {
  const [saved, setSaved] = useState(current);
  const [message, setMessage] = useState<Message>(null);
  const { choice, setChoice, edit } = useChoice(choiceOf(current, fallback), setMessage);
  const chosen = usePictures(setMessage);
  const inUse = choiceOf(saved, fallback);
  const partsNow = () => partsOf(choice, inUse, chosen.now.current);
  const sending = usePublish(setMessage, partsNow, (part, brand) => {
    setSaved(brand);
    if (part !== 'look' && part !== 'theme') {
      chosen.put(part, undefined);
    }
  });
  const goBack = (next: Message) => {
    setChoice(inUse);
    chosen.clear();
    setMessage(next);
  };
  return {
    ...sending,
    ...choice,
    ...waiting(choice, inUse, chosen.picked),
    message,
    pictures: picturesOf(chosen.picked, saved),
    setColor: (mainColor) => edit({ look: lookFor(mainColor, saved) }),
    setTheme: (theme) => edit({ theme }),
    pick: chosen.pick,
    settled: chosen.settled,
    remove: (kind) => {
      setMessage(null);
      // With none in use, taking back the one just chosen changes nothing.
      chosen.put(kind, saved[kind] === null ? undefined : null);
    },
    reset: () => goBack(null),
    undo: () => goBack({ tone: 'done', text: COPY.undone }),
    putBack: (unsaved) => {
      edit(unsaved.look ? { look: unsaved.look } : {});
      chosen.change(unsaved.pictures);
    },
  };
}
