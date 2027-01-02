import type { BrandLook, LearnerThemeId } from '@open-lms/contracts';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import { choiceOf, ownBeside, partsOf, type Choice, type Part } from './brand-parts';
import type { SavesItself } from './last-change';
import type { ColorEdits } from './palettes';
import type { Turn } from './turn';
import { useAutosave } from './use-autosave';
import type { Chosen } from './use-chosen';
import type { useSeen } from './use-seen';

/**
 * Colors and the theme can be put back exactly, so they save themselves. Files cannot: the one
 * before is gone once another is saved. Those wait for Publish, and so do suggested colors, which
 * belong to the logo that came with them.
 */
const ownParts = (choice: Choice, inUse: Choice): Part[] =>
  partsOf({ ...choice, look: ownBeside(choice, inUse.look) ?? choice.look }, inUse, {}).map(
    (part) => ({ ...part, itself: true }),
  );

interface Options {
  turn: Turn;
  answers: ReturnType<typeof useSeen>;
  fallback: LearnerThemeId;
  on: boolean;
}

/** The choices made here, each of which is then saved. */
function editsOf(chosen: Chosen['chosen'], begin: () => void, touch: (of: SavesItself) => void) {
  return {
    setLook: (look: BrandLook, edits?: ColorEdits) => {
      // Edits come from the picker, whose whole visit is one change.
      if (!edits) {
        begin();
      }
      chosen.setLook(look, edits);
      touch('look');
    },
    setTheme: (theme: LearnerThemeId) => {
      begin();
      chosen.edit({ theme });
      touch('theme');
    },
    keepColors: () => {
      begin();
      const putBack = chosen.keepColors();
      return () => {
        putBack();
        touch('look');
      };
    },
  };
}

/** A website can supply one color while a picker edit to the other is pending or refused. */
function includesPickerEdit({ colors }: Part, own?: BrandLook): boolean {
  return !!own && (colors?.mainColor === own.mainColor || colors?.accentColor === own.accentColor);
}

/** What saves itself on the Brand page. Off: nothing does, as in setup. */
export function useSelfSaving({ chosen, live, saved, onSaved }: Chosen, options: Options) {
  const { turn, answers, fallback, on } = options;
  // Read when the write gets its turn, after any earlier save has answered.
  const guard = (part: Part) =>
    answers.track({ ...part, send: (previous) => part.send(previous, answers.seen()) });
  const auto = useAutosave({
    turn,
    partsNow: () => (on ? ownParts(chosen.now.current, choiceOf(live.current, fallback)) : []),
    guard,
    choiceOfBrand: (brand = live.current) => choiceOf(brand, fallback),
    onSaved,
    change: chosen.edit,
  });
  const without = (parts: readonly Part[], waits: unknown): readonly Part[] =>
    on ? parts.filter(({ of }) => of !== 'theme' && (of !== 'look' || waits)) : parts;
  const toPublish = (parts: readonly Part[], own?: BrandLook) =>
    without(parts, own).map((part) =>
      on && includesPickerEdit(part, own) ? guard(part) : answers.track(part),
    );
  /** For Undo of what waits for Publish: a color or theme on its way to being saved stays. */
  const withoutWaiting = (inUse: Choice): Choice => {
    const { now } = chosen;
    const own = ownBeside(now.current, inUse.look);
    return on ? { ...now.current, look: own ?? now.current.look, own: undefined } : inUse;
  };
  const waits = ownBeside(chosen.choice, saved.look ?? STANDARD_LOOK);
  const brand = {
    saving: auto.state,
    whyNotSaved: auto.failed,
    shownLook: waits ? null : chosen.choice.look,
    saveNow: auto.save,
    saveAgain: auto.again,
    undoSaved: auto.undo,
    ...editsOf(chosen, auto.begin, on ? auto.touch : () => undefined),
  };
  const { flush, clearLookFailure } = auto;
  return { brand, flush, clearLookFailure, without, withoutWaiting, toPublish };
}
