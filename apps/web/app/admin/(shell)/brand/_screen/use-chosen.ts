import type { LearnerThemeId } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { BrandView } from '../../../../_api/brand';
import { useFontDraft } from '../_font/use-font-draft';
import {
  changedPictures,
  choiceAfter,
  choiceOf,
  partsOf,
  picturesAfter,
  type Choice,
  type Part,
  type Picked,
} from './brand-parts';
import type { OnSaved } from './send-parts';
import { useChoice } from './use-choice';
import { usePictures, type Say } from './use-pictures';

type PartsNow = () => readonly Part[];

/** The brand in use, and what was chosen here since. */
export function useChosen(current: BrandView, fallback: LearnerThemeId, say: Say) {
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
  return { saved, live, chosen, pictures, waiting, partsNow, onSaved, font };
}

export type Chosen = ReturnType<typeof useChosen>;
