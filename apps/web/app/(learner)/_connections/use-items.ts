import { useEffect, useRef, useState } from 'react';
import type { Connector } from '../_learning/model';
import { useSeenAgain } from '../_themes/_shared/use-seen-again';
import { useOnComeBack } from './use-on-come-back';
import { readItems } from './read-items';

export type Items = readonly Connector[];

const LOOK_MS = 5000;
const LOOKS = 24;

/** Lists that were on the screen before. Back shows such a page again as it was drawn then. */
const shownBefore = new WeakSet<Items>();

/** Looks now and then while a first read is running, for two minutes at most. */
function useLooksWhileReading(reading: boolean, look: () => void): void {
  const latest = useRef(look);
  useEffect(() => {
    latest.current = look;
  });
  useEffect(() => {
    if (!reading) {
      return;
    }
    let left = LOOKS;
    const timer = setInterval(() => {
      left -= 1;
      latest.current();
      if (left === 0) {
        clearInterval(timer);
      }
    }, LOOK_MS);
    return () => clearInterval(timer);
  }, [reading]);
}

function useOnBack(given: Items, look: () => void): void {
  const first = useRef(look);
  useEffect(() => {
    if (shownBefore.has(given)) {
      first.current();
    }
    return () => void shownBefore.add(given);
  }, [given]);
}

const asBefore = (items: Items): Items => items;

export interface ShownItems {
  items: Items;
  /** Shows a change made here, if any. What was asked for before it no longer counts. */
  take: (change?: (items: Items) => Items) => void;
  /** Asks what is stored and shows it. Null when nothing answers: then nothing changes. */
  look: () => Promise<Items | null>;
}

interface Watch {
  /** True while something is being saved: nobody looks then. */
  isBusy: boolean;
  /** Told each list that is shown. */
  seen: (items: Items) => void;
}

/**
 * The accounts as they are stored. The page starts with the ones it was drawn with, and then asks
 * for them alone: drawing the whole page anew would, on a bad network, take away what the person
 * types on it.
 */
export function useItems(given: Items, { isBusy, seen }: Watch): ShownItems {
  const [items, setItems] = useState(given);
  const asked = useRef(0);
  const shown = useRef(0);
  const running = useRef(false);
  const take = (change = asBefore): void => {
    discardReturn();
    asked.current += 1;
    shown.current = asked.current;
    setItems(change);
  };
  const look = async (): Promise<Items | null> => {
    asked.current += 1;
    const turn = asked.current;
    const now = await readItems();
    if (now.ok && turn > shown.current) {
      shown.current = turn;
      setItems(now.data);
      seen(now.data);
    }
    return now.ok ? now.data : null;
  };
  // Coming back to a page says so up to three times, and is one look.
  const lookOnce = async (): Promise<void> => {
    if (!running.current) {
      running.current = true;
      await look();
      running.current = false;
    }
  };
  const lookWhenIdle = async (): Promise<void> => (isBusy ? undefined : lookOnce());
  useLooksWhileReading(
    items.some(({ reading }) => reading),
    () => void lookWhenIdle(),
  );
  useOnBack(given, () => void lookOnce());
  // A page that is brought back is still busy with leaving, which is over.
  useOnComeBack(() => void lookOnce());
  const discardReturn = useSeenAgain(lookWhenIdle);
  return { items, take, look };
}
