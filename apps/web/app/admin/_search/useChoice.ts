import { useState, type KeyboardEvent } from 'react';
import { seeAll } from './copy';
import type { Hit, HitGroup } from './types';

export interface OptionGroup {
  kind: HitGroup['kind'];
  options: readonly (Hit & { at: number })[];
}

/** Every line of the list in order, each with its place: the matches, then the way to the rest. */
export function optionsOf(groups: readonly HitGroup[]): OptionGroup[] {
  let at = 0;
  return groups.map(({ kind, hits, more }) => ({
    kind,
    options: [...hits, ...(more ? [{ id: 'more', title: seeAll(kind), href: more }] : [])].map(
      (hit) => ({ ...hit, at: at++ }),
    ),
  }));
}

export const optionId = (list: string, at: number): string => `${list}-${at}`;

interface Choice {
  /** The list as drawn: a new one starts at its first line again. */
  shown: unknown;
  count: number;
  list: string;
  /** The list is of other words than those in the field. */
  isOld: boolean;
}

const STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };

/** The line the keyboard is on. Enter follows its link, as a click does. */
export function useChoice({ shown, count, list, isOld }: Choice) {
  const [chosen, choose] = useState({ of: shown, at: 0 });
  const at = chosen.of === shown ? chosen.at : 0;
  const press = (event: KeyboardEvent<HTMLInputElement>): void => {
    const step = STEPS[event.key];
    if (event.nativeEvent.isComposing || count === 0) {
      return;
    }
    if (step !== undefined) {
      event.preventDefault();
      const next = (at + step + count) % count;
      choose({ of: shown, at: next });
      document.getElementById(optionId(list, next))?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!isOld) {
        document.getElementById(optionId(list, at))?.click();
      }
    }
  };
  return { at, press };
}
