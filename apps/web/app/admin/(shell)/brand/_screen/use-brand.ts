'use client';

import type { BrandLook, LearnerThemeId } from '@open-lms/contracts';
import { useState } from 'react';
import type { BrandView, PictureKind } from '../../../../_api/brand';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import type { FontDraft } from '../_font/use-font-draft';
import {
  changesIn,
  stateOf,
  lookFor,
  choiceOf,
  ownBeside,
  picturesOf,
  type Choice,
  type Picked,
} from './brand-parts';
import { COPY } from './copy';
import type { Message } from './Outcome';
import type { SavesItself } from './last-change';
import type { ColorEdits } from './palettes';
import type { PartOf } from './unpublished';
import type { NotSaved, SaveState } from './use-autosave';
import { useChosen, type Chosen } from './use-chosen';
import type { useChoice } from './use-choice';
import type { usePictures } from './use-pictures';
import { usePublishEdits } from './use-publish';
import { useSaves, type SaveOptions } from './use-saves';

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
  isReading: (kind: PictureKind) => boolean;
  changed: boolean;
  /** What was changed here and not published. */
  changes: readonly PartOf[];
  /** Those of them that wait for Publish. The others save themselves. */
  toPublish: readonly PartOf[];
  /** What came of what saves itself. Null: nothing to say. */
  saving: SaveState | null;
  /** Why the colors or the theme are not saved. */
  whyNotSaved: NotSaved;
  /** Colors that may be shown on the whole page: not those a website only suggested. */
  shownLook: BrandLook | null;
  /** Saves now what saves itself. False when it did not work. */
  saveNow: () => Promise<boolean>;
  /** The same after it failed. */
  saveAgain: (of: SavesItself) => Promise<boolean>;
  /** Takes back the last change that saved itself, and saves that. */
  undoSaved: () => void;
  /** Begins a visit to the color picker. What it gives puts these colors back. */
  keepColors: () => (fields: readonly (keyof BrandLook)[]) => void;
  /** The theme learners see now. */
  liveTheme: LearnerThemeId;
  getLiveLook: () => BrandLook;
  discardPicture: (kind: 'logo' | 'icon') => void;
  unsaved: Unsaved;
  busy: boolean;
  message: Message;
  /** Setup still offers one color. */
  setColor: (mainColor: string) => void;
  explicitGold?: boolean;
  setLook: (look: BrandLook, edits?: ColorEdits) => void;
  suggestLook: ReturnType<typeof useChoice>['suggestLook'];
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

/**
 * The brand in use, what was changed here and not published, and what came of publishing.
 * `fallback` is the theme learners see while none was picked.
 */
export function useBrand(
  current: BrandView,
  fallback: LearnerThemeId,
  options: SaveOptions = {},
): BrandDraft {
  const [message, setMessage] = useState<Message>(null);
  const edits = usePublishEdits(setMessage);
  const draft = useChosen(current, fallback, edits.say);
  const { saved, chosen, pictures, waiting, partsNow, font } = draft;
  const saves = useSaves(draft, { ...options, fallback, setMessage, edits });
  const { own, onWay, unsure } = saves;
  const inUse = choiceOf(saved, fallback);
  return {
    ...chosen.choice,
    font,
    busy: saves.busy,
    ...stateOf(chosen.choice, inUse, pictures.picked, changesIn(onWay, waiting)),
    toPublish: changesIn(onWay, own.without(waiting, ownBeside(chosen.choice, inUse.look))),
    message: message ?? unsure,
    pictures: picturesOf(pictures.picked, saved),
    ...brandActions(draft, edits, () => own.withoutWaiting(inUse), unsure),
    ...own.brand,
    publish: saves.publish,
    isAllLive: () => partsNow().length === 0,
  };
}

function brandActions(
  { chosen, pictures, font, saved, live }: Chosen,
  edits: ReturnType<typeof usePublishEdits>,
  before: () => Choice,
  unsure: Message,
) {
  const goBack = (next: Message) => {
    chosen.change(before());
    pictures.clear();
    font.clear();
    edits.track(edits.say)(next);
  };
  return {
    getLiveLook: () => live.current.look ?? STANDARD_LOOK,
    discardPicture: edits.track(pictures.discard),
    setColor: (mainColor: string) => chosen.edit({ look: lookFor(mainColor, saved.look) }),
    reading: pictures.reading,
    isReading: pictures.isReading,
    suggestLook: edits.track(chosen.suggestLook),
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
