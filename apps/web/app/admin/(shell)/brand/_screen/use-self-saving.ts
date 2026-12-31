import type { BrandLook, LearnerThemeId } from '@open-lms/contracts';
import { choiceOf, type Choice, type Part } from './brand-parts';
import type { SavesItself } from './last-change';
import type { ColorEdits } from './palettes';
import type { Turn } from './turn';
import { useAutosave } from './use-autosave';
import type { Chosen } from './use-chosen';

/**
 * Colors and the theme can be put back exactly, so they save themselves. Files cannot: the one
 * before is gone once another is saved. Those wait for Publish, and so do suggested colors, which
 * belong to the logo that came with them.
 */
const savesItself =
  ({ suggested }: Choice) =>
  ({ of }: Part): boolean =>
    of === 'theme' || (of === 'look' && !suggested);

interface Options {
  turn: Turn;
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
      return (fields: readonly (keyof BrandLook)[]) => {
        putBack(fields);
        touch('look');
      };
    },
  };
}

/** What saves itself on the Brand page. Off: nothing does, as in setup. */
export function useSelfSaving({ chosen, live, partsNow, onSaved }: Chosen, options: Options) {
  const { turn, fallback, on } = options;
  const auto = useAutosave({
    turn,
    partsNow: () => (on ? partsNow().filter(savesItself(chosen.now.current)) : []),
    guard: (parts) => {
      const seen = live.current;
      return parts.map((part) => ({ ...part, send: (previous) => part.send(previous, seen) }));
    },
    choiceOfBrand: (brand = live.current) => choiceOf(brand, fallback),
    onSaved,
    change: chosen.edit,
  });
  const without = (parts: readonly Part[], choice: Choice): readonly Part[] =>
    on ? parts.filter((part) => !savesItself(choice)(part)) : parts;
  /** For Undo of what waits for Publish: a color or theme on its way to being saved stays. */
  const withoutWaiting = (inUse: Choice): Choice => {
    const own = chosen.now.current;
    if (!on) {
      return inUse;
    }
    return own.suggested ? { look: inUse.look, theme: own.theme } : own;
  };
  const brand = {
    saving: auto.state,
    shownLook: chosen.choice.suggested ? null : chosen.choice.look,
    saveNow: auto.save,
    saveAgain: auto.again,
    undoSaved: auto.undo,
    ...editsOf(chosen, auto.begin, on ? auto.touch : () => undefined),
  };
  return { brand, flush: auto.flush, without, withoutWaiting };
}
