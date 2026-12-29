import type { BrandLook } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import type { Choice } from './brand-parts';
import { previewLook, type ColorEdits } from './palettes';
import type { Say } from './use-pictures';

/** The colors and the theme chosen here. */
export function useChoice(first: Choice, say: Say) {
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
  const setLook = (look: BrandLook, edits?: ColorEdits) => {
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
