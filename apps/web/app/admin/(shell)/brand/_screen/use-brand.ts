'use client';

import type { BrandLook, LearnerThemeId } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { BrandView, PictureKind } from '../../../../_api/brand';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import { useFontDraft, type FontDraft } from '../_font/use-font-draft';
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
  type Choice,
  type OnSaved,
  type Part,
  type Picked,
} from './brand-parts';
import { COPY } from './copy';
import type { Message } from './Outcome';
import type { PartOf } from './unpublished';
import { previewLook, type ColorEdits } from './palettes';
import { usePictures, type Say } from './use-pictures';
import { usePublish, usePublishEdits } from './use-publish';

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
  liveLook: BrandLook;
  discardPicture: (kind: 'logo' | 'icon') => void;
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
  /** True once nothing that was read is left to save. */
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
    // Website pairs are already normalized. Restoring the live gold marker must keep auto tinting.
    const look = colors.accentColor
      ? { ...current.look, ...colors }
      : previewLook(current.look, colors, current.explicitGold);
    change({ ...current, look });
  };
  return { choice, now, change, edit, setLook, suggestLook };
}

type PartsNow = () => readonly Part[];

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
      pictures.discard(picture.kind, picture.body);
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
  return { saved, chosen, pictures, waiting, partsNow, onSaved, font };
}

/**
 * The brand in use, what was changed here and not published, and what came of publishing.
 * `fallback` is the theme learners see while none was picked.
 */
export function useBrand(
  current: BrandView,
  fallback: LearnerThemeId,
  options: { waitForPictures?: boolean; discardConflictingIcon?: boolean } = {},
): BrandDraft {
  const [message, setMessage] = useState<Message>(null);
  const edits = usePublishEdits(setMessage);
  const draft = useChosen(current, fallback, edits.say);
  const { saved, chosen, pictures, waiting, partsNow, onSaved, font } = draft;
  const { busy, onWay, unsure, publish } = usePublish({
    setMessage,
    partsNow,
    onSaved,
    onIconChanged: options.discardConflictingIcon ? () => pictures.discard('icon') : undefined,
    beforeSend: options.waitForPictures ? edits.waitFor(pictures.pendingReads) : undefined,
  });
  const inUse = choiceOf(saved, fallback);
  return {
    ...chosen.choice,
    font,
    busy,
    ...stateOf(chosen.choice, inUse, pictures.picked, changesIn(onWay, waiting)),
    message: message ?? unsure,
    pictures: picturesOf(pictures.picked, saved),
    ...brandActions(draft, edits, inUse, unsure),
    publish,
    isAllLive: () => partsNow().length === 0,
  };
}

function brandActions(
  { chosen, pictures, font, saved }: ReturnType<typeof useChosen>,
  edits: ReturnType<typeof usePublishEdits>,
  inUse: Choice,
  unsure: Message,
) {
  const goBack = (next: Message) => {
    chosen.change(inUse);
    pictures.clear();
    font.clear();
    edits.track(edits.say)(next);
  };
  return {
    liveLook: inUse.look,
    discardPicture: edits.track(pictures.discard),
    setColor: (mainColor: string) => chosen.edit({ look: lookFor(mainColor, saved) }),
    reading: pictures.reading,
    setLook: chosen.setLook,
    suggestLook: edits.track(chosen.suggestLook),
    setTheme: (theme: LearnerThemeId) => chosen.edit({ theme }),
    pick: pictures.pick,
    prepare: (kind: PictureKind, file: File) =>
      edits.prepare(pictures.prepare(kind, file, saved.iconVersion ?? 'none')),
    watchReads: pictures.watchReads,
    remove: pictures.remove,
    reset: () => goBack(null),
    undo: () => goBack(unsure ?? { tone: 'done', text: COPY.undone }),
    putBack: (unsaved: Unsaved) => {
      chosen.edit(unsaved.look ? { look: unsaved.look } : {});
      pictures.putBack(unsaved.pictures);
    },
  };
}
