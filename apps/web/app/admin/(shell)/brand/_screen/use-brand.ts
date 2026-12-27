'use client';

import type { BrandLook, LearnerThemeId, PictureBody } from '@open-lms/contracts';
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { BrandView, PictureKind } from '../../../../_api/brand';
import { sameLook } from '../../../../_brand/palette';
import { useFontDraft, type FontDraft } from '../_font/use-font-draft';
import {
  changedPictures,
  choiceAfter,
  choiceOf,
  lookFor,
  partsOf,
  picturesAfter,
  sendAll,
  type Choice,
  type OnSaved,
  type Part,
  type Picked,
} from './brand-parts';
import type { PictureFailure } from './change';
import { COPY, wordsFor } from './copy';
import type { Message } from './Outcome';
import type { PartOf } from './unpublished';
import { usePictures, type Say } from './use-pictures';

/** What was changed here and not saved. */
export interface Unsaved {
  /** Null while the colors are those in use. */
  look: BrandLook | null;
  pictures: Picked;
}

export interface BrandDraft {
  font?: FontDraft;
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
  /**
   * Watches the files that are read from now on. What it gives waits for them, also for those that
   * are chosen meanwhile, and says false when one could not be read.
   */
  watchReads: () => () => Promise<boolean>;
  remove: (kind: PictureKind) => void;
  /**
   * True once nothing that was read is left to save. It does not wait for a file that is still
   * being read: what is live is said at once.
   */
  publish: () => Promise<boolean>;
  /** As of now, also for a function that began before the last change. */
  isAllLive: () => boolean;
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

/** The colors and the theme chosen here. */
function useChoice(first: Choice, say: Say) {
  const [choice, setChoice] = useState(first);
  // As it is now, also once an answer comes to what was sent before the last change.
  const now = useRef(first);
  const change = (next: Choice) => {
    now.current = next;
    setChoice(next);
  };
  const edit = (part: Partial<Choice>) => {
    say(null);
    change({ ...now.current, ...part });
  };
  return { choice, now, change, edit };
}

type PartsNow = () => readonly Part[];

const messageOf = (failure: PictureFailure, someSaved: boolean): NonNullable<Message> => ({
  tone: 'failed',
  text: wordsFor(failure, someSaved),
  reload: failure.kind === 'company_changed',
  unsure: failure.kind === 'unreachable',
});

/** Sends the changes and tells what came of it. */
function usePublish(
  setMessage: Dispatch<SetStateAction<Message>>,
  partsNow: PartsNow,
  onSaved: OnSaved,
) {
  const [busy, setBusy] = useState(false);
  /** Sent, and the answer is not here: not live yet, whatever was chosen since. */
  const [onWay, setOnWay] = useState<readonly PartOf[]>([]);
  /** That an answer was lost. Until another one comes, nobody here knows what is live. */
  const [unsure, setUnsure] = useState<Message>(null);
  const publish = async (): Promise<boolean> => {
    const parts = partsNow();
    setBusy(true);
    setOnWay(parts.map(({ of }) => of));
    setMessage(null);
    let someSaved = false;
    const result = await sendAll(parts, (part, brand, sent) => {
      someSaved = true;
      setUnsure(null);
      setOnWay((before) => before.filter((of) => of !== part.of));
      onSaved(part, brand, sent);
    });
    setBusy(false);
    setOnWay([]);
    if (result?.kind === 'done') {
      // Why another file could not be read, said meanwhile, is not lost.
      setMessage((before) => before ?? { tone: 'done', text: COPY.published });
      return partsNow().length === 0;
    }
    if (result) {
      const failed = messageOf(result, someSaved);
      setMessage(failed);
      setUnsure((before) => (failed.unsure ? failed : before));
    }
    return result === null;
  };
  return { busy, onWay, unsure, publish };
}

/** What was sent and has no answer yet, and what was changed here. */
const changesIn = (onWay: readonly PartOf[], waiting: readonly Part[]): readonly PartOf[] => [
  ...new Set([...onWay, ...waiting.map(({ of }) => of)]),
];

type State = Pick<BrandDraft, 'changes' | 'changed' | 'liveTheme' | 'unsaved'>;

/** What was changed here and is not live, beside what is. */
function stateOf(
  { look }: Choice,
  inUse: Choice,
  pictures: Picked,
  changes: readonly PartOf[],
): State {
  return {
    changes,
    changed: changes.length > 0,
    liveTheme: inUse.theme,
    unsaved: { look: sameLook(look, inUse.look) ? null : look, pictures },
  };
}

/** The brand in use, and what was chosen here since. */
function useChosen(current: BrandView, fallback: LearnerThemeId, say: Say) {
  const [saved, setSaved] = useState(current);
  const live = useRef(current);
  const chosen = useChoice(choiceOf(current, fallback), say);
  const pictures = usePictures(say);
  const font = useFontDraft(live, () => say(null));
  const partsIn = (choice: Choice, picked: Picked, inUse: BrandView) =>
    partsOf(choice, choiceOf(inUse, fallback), changedPictures(picked, inUse));
  const onSaved: OnSaved = ({ picture, of }, brand, sent) => {
    if (of === 'font') return;
    const [before, now] = [choiceOf(live.current, fallback), choiceOf(brand, fallback)];
    chosen.change(choiceAfter(chosen.now.current, before, now, sent));
    pictures.change(picturesAfter(pictures.now.current, live.current, sent));
    live.current = brand;
    setSaved(brand);
    if (picture) {
      pictures.published(picture.kind, picture.body);
    }
  };
  const partsNow: PartsNow = () => {
    const parts = partsIn(chosen.now.current, pictures.now.current, live.current);
    const pending = font.now();
    return pending ? [...parts, pending] : parts;
  };
  const waiting = partsIn(chosen.choice, pictures.picked, saved);
  if (font.part) waiting.push(font.part);
  return { saved, chosen, pictures, waiting, partsNow, onSaved, font };
}

/**
 * The brand in use, what was changed here and not published, and what came of publishing.
 * `fallback` is the theme learners see while none was picked.
 */
export function useBrand(current: BrandView, fallback: LearnerThemeId): BrandDraft {
  const [message, setMessage] = useState<Message>(null);
  const { saved, chosen, pictures, waiting, partsNow, onSaved, font } = useChosen(
    current,
    fallback,
    setMessage,
  );
  const { busy, onWay, unsure, publish } = usePublish(setMessage, partsNow, onSaved);
  const { choice, edit } = chosen;
  const inUse = choiceOf(saved, fallback);
  const goBack = (next: Message) => {
    chosen.change(inUse);
    pictures.clear();
    font.clear();
    setMessage(next);
  };
  const state = stateOf(choice, inUse, pictures.picked, changesIn(onWay, waiting));
  return {
    ...choice,
    font,
    busy,
    ...state,
    message: message ?? (state.changed ? null : unsure),
    pictures: picturesOf(pictures.picked, saved),
    setColor: (mainColor) => edit({ look: lookFor(mainColor, saved) }),
    setTheme: (theme) => edit({ theme }),
    pick: pictures.pick,
    watchReads: pictures.watchReads,
    remove: (kind) => {
      setMessage(null);
      pictures.remove(kind);
    },
    publish,
    isAllLive: () => partsNow().length === 0,
    reset: () => goBack(null),
    undo: () => goBack(unsure ?? { tone: 'done', text: COPY.undone }),
    putBack: (unsaved) => {
      edit(unsaved.look ? { look: unsaved.look } : {});
      pictures.putBack(unsaved.pictures);
    },
  };
}
