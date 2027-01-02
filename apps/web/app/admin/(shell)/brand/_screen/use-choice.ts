import type { BrandLook } from '@open-lms/contracts';
import { useRef, useState, type RefObject } from 'react';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import type { Choice } from './brand-parts';
import { previewLook, type ColorEdits } from './palettes';
import type { Say } from './use-pictures';

function keepLive(choice: Choice, changes: ColorEdits) {
  return choice.followLive?.filter((key) => changes[key] === undefined);
}

const changedIn = (look: BrandLook, before: BrandLook) =>
  (['mainColor', 'accentColor'] as const).filter((key) => look[key] !== before[key]);

type Fields = RefObject<ReadonlySet<keyof BrandLook>>;

/** Gives what puts back the colors that were changed since, and leaves the others as they are now. */
function keepColors(now: RefObject<Choice>, moved: Fields, change: (next: Choice) => void) {
  const before = now.current;
  moved.current = new Set();
  return () => {
    const current = now.current;
    const own = before.own ?? before.look;
    const pair = (color: (key: keyof BrandLook) => string): BrandLook => ({
      mainColor: color('mainColor'),
      accentColor: color('accentColor'),
    });
    const isMoved = (key: keyof BrandLook) => moved.current.has(key);
    // A pick also saved the other color a website suggested.
    const goesBack = (key: keyof BrandLook) => isMoved(key) || own[key] !== before.look[key];
    const latest = current.own ?? current.look;
    const { explicitGold, followLive } = current.own ? current : before;
    change({
      ...current,
      explicitGold,
      followLive,
      look: pair((key) => (isMoved(key) ? before : current).look[key]),
      own:
        before.own || current.own ? pair((key) => (goesBack(key) ? own : latest)[key]) : undefined,
    });
  };
}

/** The colors and the theme chosen here. */
export function useChoice(first: Choice, say: Say) {
  const [choice, setChoice] = useState(first);
  // As it is now, also once an answer comes to what was sent before the last change.
  const now = useRef(first);
  /** The colors changed since the picker opened. */
  const moved: Fields = useRef(new Set());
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
    moved.current = new Set([...moved.current, ...changedIn(look, now.current.look)]);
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
  const visit = () => keepColors(now, moved, change);
  return { choice, now, change, edit, setLook, suggestLook, keepColors: visit };
}
