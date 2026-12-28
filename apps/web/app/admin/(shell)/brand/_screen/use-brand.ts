'use client';

import type { BrandLook, LearnerThemeId } from '@open-lms/contracts';
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { BrandView, PictureKind } from '../../../../_api/brand';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import { useFontDraft, type FontDraft } from '../_font/use-font-draft';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import {
  changedPictures,
  changesIn,
  stateOf,
  lookFor,
  choiceAfter,
  choiceOf,
  partsOf,
  picturesAfter,
  picturesOf,
  sendAll,
  type Choice,
  type OnSaved,
  type Part,
  type Picked,
} from './brand-parts';
import { COPY, messageOf } from './copy';
import type { Message } from './Outcome';
import type { PartOf } from './unpublished';
import { previewLook, type ColorEdits } from './palettes';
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
  reading: readonly PictureKind[];
  changed: boolean;
  /** What was changed here and not published. */
  changes: readonly PartOf[];
  /** The theme learners see now. */
  liveTheme: LearnerThemeId;
  unsaved: Unsaved;
  busy: boolean;
  message: Message;
  /** Setup still offers one color. */
  setColor: (mainColor: string) => void;
  explicitGold?: boolean;
  setLook: (look: BrandLook, edits?: ColorEdits) => void;
  suggestLook: (colors: Partial<BrandLook>) => void;
  setTheme: (theme: LearnerThemeId) => void;
  pick: ReturnType<typeof usePictures>['pick'];
  prepare: ReturnType<typeof usePictures>['prepare'];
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
  const setLook: BrandDraft['setLook'] = (look, edits) => {
    const mainOnly = edits && edits.accentColor === undefined;
    const explicitGold = mainOnly
      ? now.current.explicitGold
      : edits?.accentColor === STANDARD_LOOK.accentColor;
    edit({ look, explicitGold });
  };
  const suggestLook = (colors: Partial<BrandLook>) => {
    const current = now.current;
    change({ ...current, look: previewLook(current.look, colors, current.explicitGold) });
  };
  return { choice, now, change, edit, setLook, suggestLook };
}

type SetMessage = Dispatch<SetStateAction<Message>>;
type PartsNow = () => readonly Part[];

/** Sends the changes and tells what came of it. */
function usePublish(setMessage: SetMessage, partsNow: PartsNow, onSaved: OnSaved) {
  const leaveStale = useFreshAfterLeaving();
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
      // Font uploads return a version only. They cannot confirm what is live.
      if (part.of !== 'font') {
        setUnsure(null);
      }
      setOnWay((before) => before.filter((of) => of !== part.of));
      onSaved(part, brand, sent);
    });
    setBusy(false);
    setOnWay([]);
    if (result?.kind === 'done') {
      if (unsure && parts.every(({ of }) => of === 'font')) {
        return false;
      }
      // Why another file could not be read, said meanwhile, is not lost.
      setMessage((before) => before ?? { tone: 'done', text: COPY.published });
      return partsNow().length === 0;
    }
    if (result) {
      const failed = messageOf(result, someSaved);
      setMessage(failed);
      if (failed.unsure) {
        setUnsure(failed);
        leaveStale();
      }
    }
    return result === null;
  };
  return { busy, onWay, unsure, publish };
}

/** The brand in use, and what was chosen here since. */
function useChosen(current: BrandView, fallback: LearnerThemeId, say: Say) {
  const [saved, setSaved] = useState(current);
  const live = useRef(current);
  const chosen = useChoice(choiceOf(current, fallback), say);
  const pictures = usePictures(say);
  const font = useFontDraft(live, () => say(null));
  const partsIn = (choice: Choice, picked: Picked, inUse: BrandView) =>
    partsOf(choice, choiceOf(inUse, fallback), changedPictures(picked, inUse), inUse.iconVersion);
  const onSaved: OnSaved = ({ picture, of }, brand, sent) => {
    if (of === 'font') {
      return;
    }
    const [before, now] = [choiceOf(live.current, fallback), choiceOf(brand, fallback)];
    chosen.change(choiceAfter(chosen.now.current, before, now, sent));
    pictures.change(picturesAfter(pictures.now.current, live.current, sent));
    // A different save must not silently rebase an unsaved icon, even on a retry.
    if (of !== 'icon' && pictures.editingIcon()) {
      brand = { ...brand, icon: live.current.icon, iconVersion: live.current.iconVersion };
    }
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
  if (font.part) {
    waiting.push(font.part);
  }
  return { saved, live, chosen, pictures, waiting, partsNow, onSaved, font };
}

/**
 * The brand in use, what was changed here and not published, and what came of publishing.
 * `fallback` is the theme learners see while none was picked.
 */
export function useBrand(current: BrandView, fallback: LearnerThemeId): BrandDraft {
  const [message, setMessage] = useState<Message>(null);
  const draft = useChosen(current, fallback, setMessage);
  const { saved, chosen, pictures, waiting, partsNow, onSaved, font } = draft;
  const { busy, onWay, unsure, publish } = usePublish(setMessage, partsNow, onSaved);

  const inUse = choiceOf(saved, fallback);

  const goBack = (next: Message) => {
    chosen.change(inUse);
    pictures.clear();
    font.clear();
    setMessage(next);
  };
  return {
    ...chosen.choice,
    font,
    busy,
    ...stateOf(chosen.choice, inUse, pictures.picked, changesIn(onWay, waiting)),
    message: message ?? unsure,
    pictures: picturesOf(pictures.picked, saved),
    reading: pictures.reading,
    setLook: chosen.setLook,
    suggestLook: chosen.suggestLook,
    setColor: (color) => chosen.edit({ look: lookFor(color, saved) }),
    setTheme: (theme) => chosen.edit({ theme }),
    pick: pictures.pick,
    prepare: (kind, file) => pictures.prepare(kind, file, saved.iconVersion ?? 'none'),
    watchReads: pictures.watchReads,
    remove: pictures.remove,
    publish,
    isAllLive: () => partsNow().length === 0,
    reset: () => goBack(null),
    undo: () => goBack(unsure ?? { tone: 'done', text: COPY.undone }),
    putBack: (unsaved) => {
      chosen.edit(unsaved.look ? { look: unsaved.look } : {});
      pictures.putBack(unsaved.pictures);
    },
  };
}
