import type { LearnerThemeId } from '@open-lms/contracts';
import { useEffect, useRef } from 'react';
import type { BrandView } from '../../../../_api/brand';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import { choiceOf, type Part, type Seen } from './brand-parts';
import type { BrandResult } from './change';
import type { Chosen } from './use-chosen';

type Known = Record<'mainColor' | 'accentColor', readonly string[]> & {
  theme: readonly BrandView['theme'][];
};
const FIELDS = ['mainColor', 'accentColor', 'theme'] as const;

const liveIn = ({ look, theme }: BrandView) => ({ ...(look ?? STANDARD_LOOK), theme });
const sentIn = ({ colors, theme }: Part) => ({ ...colors, ...(theme && { theme }) });

/**
 * What may be saved over, for each field: the live value the page showed last, and what this page
 * sent itself. A live value beside another choice was seen by nobody here.
 */
function useKnown({ saved, chosen }: Chosen, fallback: LearnerThemeId) {
  const first = liveIn(saved);
  const known = useRef<Known>({
    mainColor: [first.mainColor],
    accentColor: [first.accentColor],
    theme: [first.theme],
  });
  const know = (field: keyof Known, values: readonly unknown[]) => {
    known.current = { ...known.current, [field]: values };
  };
  const { look, theme } = chosen.choice;
  useEffect(() => {
    const inUse = choiceOf(saved, fallback);
    const [shown, live] = [
      { ...look, theme },
      { ...inUse.look, theme: inUse.theme },
    ];
    for (const field of FIELDS) {
      const value = liveIn(saved)[field];
      const values: readonly unknown[] = known.current[field];
      if (shown[field] === live[field] && !values.includes(value)) {
        know(field, [value]);
      }
    }
  });
  return { known, know };
}

/** Lets no save go over a change that nobody saw here. */
export function useSeen(draft: Chosen, fallback: LearnerThemeId) {
  const { known, know } = useKnown(draft, fallback);
  const track = (part: Part): Part => ({
    ...part,
    send: async (...args) => {
      // A call that never left throws, and has no answer either.
      const result = await part.send(...args).catch((): BrandResult => ({ kind: 'unreachable' }));
      for (const [field, value] of Object.entries(sentIn(part)) as [keyof Known, string][]) {
        if (result.kind === 'done') {
          know(field, [value]);
        } else if (result.kind === 'unreachable') {
          know(field, [...known.current[field], value]);
        }
      }
      return result;
    },
  });
  const seen = (): Seen => {
    const { mainColor, accentColor, theme: themes } = known.current;
    const longer = mainColor.length > accentColor.length ? mainColor : accentColor;
    const looks = longer.map((_, at) => ({
      mainColor: mainColor[at],
      accentColor: accentColor[at],
    }));
    return { looks, themes };
  };
  return { track, seen };
}
