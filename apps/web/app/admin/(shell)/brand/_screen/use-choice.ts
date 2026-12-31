import type { BrandLook } from '@open-lms/contracts';
import { useRef, useState, type RefObject } from 'react';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import type { Choice } from './brand-parts';
import { previewLook, type ColorEdits } from './palettes';
import type { Say } from './use-pictures';

function keepLive(choice: Choice, changes: ColorEdits) {
  return choice.followLive?.filter((key) => changes[key] === undefined);
}

/** Gives what puts these colors back, whatever a website suggested meanwhile. */
function keepColors(now: RefObject<Choice>, change: (next: Choice) => void) {
  const before = now.current;
  return (fields: readonly (keyof BrandLook)[]) => {
    const current = now.current;
    const { look, explicitGold, followLive, own } = before;
    if (own || !current.own) {
      change({ ...current, look, explicitGold, followLive, own });
      return;
    }
    // A website answered during the visit: only what was picked by hand goes back.
    const back = fields.map((field) => [field, look[field]]);
    const colors = Object.fromEntries(back) as Partial<BrandLook>;
    change({
      ...current,
      look: { ...current.look, ...colors },
      own: { ...current.own, ...colors },
    });
  };
}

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
    change({
      ...now.current,
      ...(part.look && { followLive: undefined, own: undefined }),
      ...part,
    });
  };
  const setLook = (look: BrandLook, edits?: ColorEdits) => {
    const mainOnly = edits && edits.accentColor === undefined;
    const explicitGold = mainOnly
      ? now.current.explicitGold
      : edits?.accentColor === STANDARD_LOOK.accentColor;
    edit({ look, explicitGold, followLive: keepLive(now.current, edits ?? look) });
  };
  const suggestLook = (colors: Partial<BrandLook>, withdrawn: (keyof BrandLook)[]) => {
    const current = now.current;
    // Website pairs are already normalized. Restoring the live gold marker must keep auto tinting.
    const look = colors.accentColor
      ? { ...current.look, ...colors }
      : previewLook(current.look, colors, current.explicitGold);
    const followLive = [...(keepLive(current, colors) ?? []), ...withdrawn];
    change({ ...current, look, followLive, own: current.own ?? current.look });
  };
  return {
    choice,
    now,
    change,
    edit,
    setLook,
    suggestLook,
    keepColors: () => keepColors(now, change),
  };
}
