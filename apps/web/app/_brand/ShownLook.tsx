'use client';

import type { BrandLook } from '@open-lms/contracts';
import {
  createContext,
  startTransition,
  useContext,
  useEffect,
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import { sameLook, STANDARD_LOOK } from './palette';

type Look = BrandLook | null;

const ShownLook = createContext<Look | undefined>(undefined);
const ShowLook = createContext<(look: Look) => void>(() => undefined);

interface Props {
  /** The saved look, or null for the standard one. */
  look: Look;
  children: (look: Look) => ReactNode;
}

/** Lets a page inside show other colors than the saved ones, on everything around it too. */
export function ShownLookScope({ look, children }: Props): JSX.Element {
  const [other, show] = useState<Look>(null);
  const shown = other && !sameLook(other, look ?? STANDARD_LOOK) ? other : look;
  return (
    <ShowLook value={show}>
      <ShownLook value={shown}>{children(shown)}</ShownLook>
    </ShowLook>
  );
}

/** The colors to draw in now. `saved` counts where no page can show others. */
export function useShownLook(saved: Look): Look {
  const shown = useContext(ShownLook);
  return shown === undefined ? saved : shown;
}

/** Shows these colors around the page until it is left. Null: the saved ones. */
export function useShowLook(look: Look): void {
  const show = useContext(ShowLook);
  useEffect(() => {
    // Drawing the whole page again takes longer than a step of the picker, which goes first.
    startTransition(() => show(look));
  }, [show, look]);
  useEffect(() => () => show(null), [show]);
}
